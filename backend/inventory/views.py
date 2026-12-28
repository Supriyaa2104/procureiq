from rest_framework import generics
from rest_framework.views import APIView
from rest_framework.response import Response
from django.db.models import Sum, F
from quotations.models import Quotation
from accounts.permissions import IsAuthenticatedReadOnly, IsProcurementOrAdmin
from .models import Brand, InventoryItem, StockMovement
from .serializers import (
    BrandSerializer, InventoryItemSerializer, StockMovementSerializer,
    normalize_brand_name,
)


class BrandListCreateView(generics.ListCreateAPIView):
    """
    List brands (optionally filtered to those linked to a specific item via ?item_name=...),
    or create a new brand with duplicate/typo protection.
    """
    serializer_class = BrandSerializer

    def get_queryset(self):
        item_name = (self.request.query_params.get("item_name") or "").strip()
        if not item_name:
            return Brand.objects.all().order_by("name")

        key = normalize_brand_name(item_name).casefold()
        known_names = set(InventoryItem.objects.values_list("name", flat=True))
        known_names.update(Quotation.objects.values_list("item_name", flat=True))
        matched_names = [n for n in known_names if normalize_brand_name(n).casefold() == key]

        brand_ids = set(
            InventoryItem.objects.filter(name__in=matched_names).values_list("brand_id", flat=True)
        )
        brand_ids.update(
            Quotation.objects.filter(item_name__in=matched_names).values_list("brand_id", flat=True)
        )
        brand_ids.discard(None)
        return Brand.objects.filter(id__in=brand_ids).order_by("name")

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsProcurementOrAdmin()]
        return [IsAuthenticatedReadOnly()]


class InventoryItemListCreateView(generics.ListCreateAPIView):
    queryset = InventoryItem.objects.all().order_by("name")
    serializer_class = InventoryItemSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsProcurementOrAdmin()]
        return [IsAuthenticatedReadOnly()]


class InventoryItemDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = InventoryItem.objects.all()
    serializer_class = InventoryItemSerializer

    def get_permissions(self):
        if self.request.method == "GET":
            return [IsAuthenticatedReadOnly()]
        return [IsProcurementOrAdmin()]


class StockMovementListCreateView(generics.ListCreateAPIView):
    queryset = StockMovement.objects.all().order_by("-created_at")
    serializer_class = StockMovementSerializer
    permission_classes = [IsProcurementOrAdmin]

    def perform_create(self, serializer):
        serializer.save(recorded_by=self.request.user)


class LowStockListView(generics.ListAPIView):
    serializer_class = InventoryItemSerializer
    permission_classes = [IsAuthenticatedReadOnly]

    def get_queryset(self):
        return InventoryItem.objects.filter(current_stock__lte=F("low_stock_threshold"))


class InventoryAnalyticsView(APIView):
    permission_classes = [IsAuthenticatedReadOnly]

    def get(self, request):
        items = InventoryItem.objects.select_related("brand").all()

        low_stock_count = sum(1 for i in items if i.is_low_stock)
        total_items = items.count()

        stock_in_total = StockMovement.objects.filter(movement_type="IN").aggregate(
            total=Sum("quantity")
        )["total"] or 0
        stock_out_total = StockMovement.objects.filter(movement_type="OUT").aggregate(
            total=Sum("quantity")
        )["total"] or 0

        stock_levels = [
            {
                "name": i.display_name,
                "current_stock": float(i.current_stock),
                "unit": i.unit,
                "is_low_stock": i.is_low_stock,
            }
            for i in items
        ]

        recent_movements = StockMovement.objects.select_related("item__brand").order_by("-created_at")[:10]
        recent_movements_data = [
            {
                "item_name": m.item.display_name,
                "movement_type": m.movement_type,
                "quantity": float(m.quantity),
                "reason": m.reason,
                "created_at": m.created_at,
            }
            for m in recent_movements
        ]

        return Response({
            "total_items": total_items,
            "low_stock_count": low_stock_count,
            "total_stock_in": float(stock_in_total),
            "total_stock_out": float(stock_out_total),
            "stock_levels": stock_levels,
            "recent_movements": recent_movements_data,
        })