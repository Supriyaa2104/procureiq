from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("inventory", "0002_brand_alter_inventoryitem_name_inventoryitem_brand_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="inventoryitem",
            name="selling_price",
            field=models.DecimalField(decimal_places=2, default=0, help_text="Default selling price for this product/brand", max_digits=10),
        ),
    ]
