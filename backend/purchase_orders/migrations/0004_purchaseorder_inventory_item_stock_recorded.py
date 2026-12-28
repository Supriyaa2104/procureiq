from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("inventory", "0003_inventoryitem_selling_price"),
        ("purchase_orders", "0003_purchaseorder_approved_at_purchaseorder_approved_by"),
    ]

    operations = [
        migrations.AddField(
            model_name="purchaseorder",
            name="inventory_item",
            field=models.ForeignKey(
                blank=True,
                help_text="Linked inventory item to auto-update stock on delivery.",
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="purchase_orders",
                to="inventory.inventoryitem",
            ),
        ),
        migrations.AddField(
            model_name="purchaseorder",
            name="stock_recorded",
            field=models.BooleanField(default=False, help_text="Whether stock-in was recorded for this delivered PO."),
        ),
    ]
