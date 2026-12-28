from django.shortcuts import render
from rest_framework import generics
from rest_framework.views import APIView
from rest_framework.response import Response
from django.db.models import Sum, Count, F
from django.db.models.functions import TruncMonth
from django.http import HttpResponse
from accounts.permissions import IsCashierOrAdmin
from .models import Bill, BillItem, Payment
from .serializers import BillSerializer, BillItemSerializer, PaymentSerializer
from inventory.models import InventoryItem
from .invoice import make_invoice_response, email_invoice, make_qr_svg


class BillListCreateView(generics.ListCreateAPIView):
    queryset = Bill.objects.all().order_by("-created_at")
    serializer_class = BillSerializer
    permission_classes = [IsCashierOrAdmin]

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class BillDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Bill.objects.all()
    serializer_class = BillSerializer
    permission_classes = [IsCashierOrAdmin]

    def perform_destroy(self, instance):
        if instance.payments.exists():
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"detail": "Cannot delete a bill that has recorded payments."})
        # Deleting bill items restores stock via BillItem.delete().
        for item in instance.items.all():
            item.delete()
        instance.delete()


class BillInvoicePDFView(APIView):
    permission_classes = [IsCashierOrAdmin]

    def get(self, request, pk):
        try:
            bill = Bill.objects.prefetch_related("items__item__brand", "payments").get(pk=pk)
        except Bill.DoesNotExist:
            return Response({"detail": "Bill not found."}, status=404)
        download = request.query_params.get("download", "1") != "0"
        return make_invoice_response(bill, as_attachment=download)


class BillInvoiceQRView(APIView):
    """SVG payment QR for a bill with a balance due."""
    permission_classes = [IsCashierOrAdmin]

    def get(self, request, pk):
        try:
            bill = Bill.objects.prefetch_related("payments").get(pk=pk)
        except Bill.DoesNotExist:
            return Response({"detail": "Bill not found."}, status=404)
        from decimal import Decimal
        balance_due = bill.total_amount - sum((p.amount for p in bill.payments.all()), Decimal("0"))
        if balance_due <= 0:
            return Response({"detail": "No balance due."}, status=404)
        try:
            svg = make_qr_svg(bill, balance_due)
        except Exception:
            return Response({"detail": "QR unavailable."}, status=500)
        return HttpResponse(svg, content_type="image/svg+xml")


class BillEmailInvoiceView(APIView):
    permission_classes = [IsCashierOrAdmin]

    def post(self, request, pk):
        try:
            bill = Bill.objects.prefetch_related("items__item__brand", "payments").get(pk=pk)
        except Bill.DoesNotExist:
            return Response({"detail": "Bill not found."}, status=404)

        to_email = (request.data.get("email") or bill.customer_email or "").strip()
        subject = request.data.get("subject") or None
        message = request.data.get("message") or None

        if not to_email:
            return Response({"detail": "Customer email is required."}, status=400)

        # Persist email on the bill if it was provided/changed
        if to_email and to_email != (bill.customer_email or ""):
            bill.customer_email = to_email
            bill.save(update_fields=["customer_email"])

        try:
            sent_to = email_invoice(bill, to_email=to_email, subject=subject, message=message)
        except Exception as e:
            return Response({"detail": f"Failed to send email: {e}"}, status=500)

        return Response({"detail": f"Invoice emailed to {sent_to}.", "email": sent_to})


class BillItemListCreateView(generics.ListCreateAPIView):
    queryset = BillItem.objects.all()
    serializer_class = BillItemSerializer
    permission_classes = [IsCashierOrAdmin]


class BillItemDetailView(generics.RetrieveDestroyAPIView):
    """Retrieve or delete a bill item. Deleting restores the item's stock and
    recalculates the bill total/status. Editing existing items is intentionally
    not supported to keep inventory movements auditable."""
    queryset = BillItem.objects.all()
    serializer_class = BillItemSerializer
    permission_classes = [IsCashierOrAdmin]

    def perform_destroy(self, instance):
        if instance.bill.payments.exists():
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"detail": "Cannot remove items from a bill that has recorded payments."})
        instance.delete()


class PaymentListCreateView(generics.ListCreateAPIView):
    queryset = Payment.objects.all().order_by("-paid_at")
    serializer_class = PaymentSerializer
    permission_classes = [IsCashierOrAdmin]

    def perform_create(self, serializer):
        serializer.save(recorded_by=self.request.user)


class SalesAnalyticsView(APIView):
    permission_classes = [IsCashierOrAdmin]

    def get(self, request):
        # Revenue by month
        revenue_by_month = (
            Bill.objects.exclude(status="CANCELLED")
            .annotate(month=TruncMonth("created_at"))
            .values("month")
            .annotate(total=Sum("total_amount"))
            .order_by("month")
        )

        # Best-selling items by quantity sold
        best_sellers = (
            BillItem.objects.values("item__name")
            .annotate(total_qty=Sum("quantity"), total_revenue=Sum(
                F("quantity") * F("unit_price")
            ))
            .order_by("-total_qty")[:10]
        )

        # Overall totals
        total_revenue = Bill.objects.exclude(status="CANCELLED").aggregate(
            total=Sum("total_amount")
        )["total"] or 0
        total_bills = Bill.objects.exclude(status="CANCELLED").count()
        unpaid_amount = Bill.objects.filter(status__in=["UNPAID", "PARTIAL"]).aggregate(
            total=Sum("total_amount")
        )["total"] or 0

        return Response({
            "revenue_by_month": [
                {"month": r["month"].strftime("%b %Y"), "revenue": float(r["total"])}
                for r in revenue_by_month
            ],
            "best_sellers": [
                {
                    "item_name": b["item__name"],
                    "total_quantity": float(b["total_qty"]),
                    "total_revenue": float(b["total_revenue"]),
                }
                for b in best_sellers
            ],
            "total_revenue": float(total_revenue),
            "total_bills": total_bills,
            "unpaid_amount": float(unpaid_amount),
        })
