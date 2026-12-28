import re
from difflib import SequenceMatcher

from rest_framework import serializers
from .models import Brand, InventoryItem, StockMovement

SIMILARITY_CUTOFF = 0.80


def normalize_brand_name(value):
    """Collapse extra whitespace so 'Amul' and '  Amul  ' are treated as the same brand."""
    return re.sub(r"\s+", " ", str(value or "")).strip()


def check_brand_name(name, exclude_pk=None):
    """
    Guard against duplicate and misspelled brand names.
    Returns (exact_match, close_match) among existing brands.
    """
    candidate = normalize_brand_name(name)
    if not candidate:
        return None, None
    brands = Brand.objects.all()
    if exclude_pk is not None:
        brands = brands.exclude(pk=exclude_pk)

    existing = [(b, normalize_brand_name(b.name)) for b in brands]
    candidate_key = candidate.casefold()
    for brand, normalized in existing:
        if normalized.casefold() == candidate_key:
            return brand, None

    close_match = None
    best_score = 0.0
    for brand, normalized in existing:
        score = SequenceMatcher(None, candidate_key, normalized.casefold()).ratio()
        if score >= SIMILARITY_CUTOFF and score > best_score:
            best_score = score
            close_match = brand
    return None, close_match


class BrandSerializer(serializers.ModelSerializer):
    class Meta:
        model = Brand
        fields = ["id", "name"]
        # Exact/case-insensitive duplicates and near-duplicates are handled in validate_name
        extra_kwargs = {"name": {"validators": []}}

    def validate_name(self, value):
        name = normalize_brand_name(value)
        if not name:
            raise serializers.ValidationError("Brand name cannot be empty.")
        if len(name) < 2:
            raise serializers.ValidationError("Brand name must be at least 2 characters.")

        exact, close = check_brand_name(name, exclude_pk=getattr(self.instance, "pk", None))
        if exact:
            raise serializers.ValidationError(
                f"Brand '{exact.name}' already exists. Select it from the dropdown instead of creating a duplicate."
            )
        if close:
            raise serializers.ValidationError(
                f"'{name}' looks like a typo of existing brand '{close.name}'. "
                f"Select '{close.name}' from the dropdown or enter a clearly different brand name."
            )
        return name


class InventoryItemSerializer(serializers.ModelSerializer):
    is_low_stock = serializers.BooleanField(read_only=True)
    brand_name = serializers.CharField(source="brand.name", read_only=True, default=None)
    display_name = serializers.CharField(read_only=True)

    class Meta:
        model = InventoryItem
        fields = [
            "id", "name", "brand", "brand_name", "display_name", "unit",
            "current_stock", "low_stock_threshold", "selling_price", "is_low_stock", "updated_at",
        ]
        read_only_fields = ["id", "current_stock", "updated_at"]


class StockMovementSerializer(serializers.ModelSerializer):
    item_name = serializers.CharField(source="item.display_name", read_only=True)
    recorded_by_username = serializers.CharField(source="recorded_by.username", read_only=True)

    class Meta:
        model = StockMovement
        fields = [
            "id", "item", "item_name", "movement_type", "quantity",
            "reason", "recorded_by", "recorded_by_username", "created_at",
        ]
        read_only_fields = ["id", "recorded_by", "created_at"]