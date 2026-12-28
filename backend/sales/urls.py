from django.urls import path

from .views import (
    BillListCreateView, BillDetailView,
    BillInvoicePDFView, BillInvoiceQRView, BillEmailInvoiceView,
    BillItemListCreateView, BillItemDetailView,
    PaymentListCreateView, SalesAnalyticsView,
)

urlpatterns = [
    path("bills/", BillListCreateView.as_view(), name="bill_list_create"),
    path("bills/<int:pk>/", BillDetailView.as_view(), name="bill_detail"),
    path("bills/<int:pk>/invoice/", BillInvoicePDFView.as_view(), name="bill_invoice_pdf"),
    path("bills/<int:pk>/invoice/qr/", BillInvoiceQRView.as_view(), name="bill_invoice_qr"),
    path("bills/<int:pk>/email-invoice/", BillEmailInvoiceView.as_view(), name="bill_email_invoice"),
    path("bill-items/", BillItemListCreateView.as_view(), name="bill_item_list_create"),
    path("bill-items/<int:pk>/", BillItemDetailView.as_view(), name="bill_item_detail"),
    path("payments/", PaymentListCreateView.as_view(), name="payment_list_create"),
    path("analytics/sales/", SalesAnalyticsView.as_view(), name="sales_analytics"),
]
