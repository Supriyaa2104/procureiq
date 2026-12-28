import re

from rest_framework import serializers
from inventory.models import InventoryItem
from .models import PurchaseOrder, SupplierPayment

class PurchaseOrderSerializer(serializers.ModelSerializer):
    supplier_name = serializers.CharField(source="supplier.name", read_only=True)
    created_by_username = serializers.CharField(source="created_by.username", read_only=True)
    approved_by_username = serializers.CharField(source="approved_by.username", read_only=True)
    inventory_item_name = serializers.CharField(source="inventory_item.display_name", read_only=True, default=None)
    amount_paid = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    balance_due = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    requires_approval = serializers.BooleanField(read_only=True)
    is_approved = serializers.BooleanField(read_only=True)

    class Meta:
        model = PurchaseOrder
        fields = [
            "id", "supplier", "supplier_name", "quotation", "inventory_item", "inventory_item_name",
            "item_name", "quantity", "unit_price", "total_amount", "status",
            "expected_delivery_date", "actual_delivery_date", "stock_recorded",
            "created_by", "created_by_username", "created_at", "updated_at",
            "amount_paid", "balance_due",
            "approved_by", "approved_by_username", "approved_at",
            "requires_approval", "is_approved",
        ]
        read_only_fields = [
            "id", "total_amount", "created_by", "created_at", "updated_at",
            "approved_by", "approved_at", "stock_recorded",
        ]

    def validate(self, attrs):
        instance = self.instance
        quantity = attrs.get("quantity", getattr(instance, "quantity", None))
        unit_price = attrs.get("unit_price", getattr(instance, "unit_price", None))
        status = attrs.get("status", getattr(instance, "status", PurchaseOrder.Status.PENDING))
        approved_by = attrs.get("approved_by", getattr(instance, "approved_by", None))
        inventory_item = attrs.get("inventory_item", getattr(instance, "inventory_item", None))
        quotation = attrs.get("quotation", getattr(instance, "quotation", None))
        item_name = attrs.get("item_name", getattr(instance, "item_name", ""))

        if instance and instance.stock_recorded and status != PurchaseOrder.Status.DELIVERED:
            raise serializers.ValidationError({
                "status": "Stock has already been recorded for this PO; its status cannot be changed."
            })

        if not instance and status == PurchaseOrder.Status.DELIVERED:
            raise serializers.ValidationError({
                "status": "Create the PO as PENDING or CONFIRMED, then mark it DELIVERED after delivery."
            })
        if (
            instance
            and status == PurchaseOrder.Status.DELIVERED
            and instance.status != PurchaseOrder.Status.DELIVERED
            and instance.status != PurchaseOrder.Status.CONFIRMED
        ):
            raise serializers.ValidationError({
                "status": "Confirm the purchase order before marking it DELIVERED."
            })

        # Auto-link the inventory item when it can be resolved unambiguously,
        # so marking the PO DELIVERED updates stock automatically.
        if inventory_item is None and quotation and quotation.brand_id:
            inventory_item = InventoryItem.objects.filter(
                name__iexact=quotation.item_name, brand=quotation.brand
            ).first()
            if inventory_item:
                attrs["inventory_item"] = inventory_item

        if inventory_item is None and item_name:
            match = re.match(r"^(.*?)\s*\(([^()]+)\)\s*$", item_name.strip())
            if match:
                inventory_item = InventoryItem.objects.filter(
                    name__iexact=match.group(1).strip(),
                    brand__name__iexact=match.group(2).strip(),
                ).first()
                if inventory_item:
                    attrs["inventory_item"] = inventory_item

        if inventory_item and quotation and quotation.brand_id and inventory_item.brand_id != quotation.brand_id:
            raise serializers.ValidationError({
                "inventory_item": "The linked item's brand does not match the selected quotation's brand."
            })
        if inventory_item:
            attrs["item_name"] = inventory_item.display_name

        if quantity is not None and unit_price is not None:
            total_amount = quantity * unit_price
            requires_approval = total_amount >= PurchaseOrder.APPROVAL_THRESHOLD
            is_approved = approved_by is not None
            if (
                status in (PurchaseOrder.Status.CONFIRMED, PurchaseOrder.Status.DELIVERED)
                and requires_approval
                and not is_approved
            ):
                raise serializers.ValidationError({
                    "status": f"This PO (Rs. {total_amount}) requires Owner approval before it can be confirmed or delivered."
                })
        return attrs


class SupplierPaymentSerializer(serializers.ModelSerializer):
    paid_by_username = serializers.CharField(source="paid_by.username", read_only=True)

    class Meta:
        model = SupplierPayment
        fields = ["id", "purchase_order", "amount", "method", "paid_by", "paid_by_username", "paid_at"]
        read_only_fields = ["id", "paid_by", "paid_at"]