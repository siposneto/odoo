from odoo import  api, models
from odoo.exceptions import  ValidationError

BARCODE_CHECK_MAP = [
    ('stock.location', 'barcode', 'Location'),
    ('product.product', 'barcode', 'Product'),
    ('product.uom', 'barcode', 'Packaging'),
    ('stock.package.type', 'barcode', 'Package Type'),
    ('stock.package', 'name', 'Package'),
    ('stock.lot', 'name', 'Lot/Serial'),
]


class BarcodeUniquenessMixin(models.AbstractModel):
    _name = 'barcode.uniqueness.mixin'
    _description = 'Barcode Uniqueness Mixin'

    @api.constrains('barcode', 'name')
    def _check_barcode_uniqueness(self):
        if self._name in ['stock.package', 'stock.lot']:
            field_name = 'name'
        else:
            field_name = 'barcode'
        barcodes = [b for b in self.mapped(field_name) if b]
        for model_name, field, label in BARCODE_CHECK_MAP:
            if self._name == model_name:
                continue
            domain = [(field, 'in', barcodes)]
            if self.env[model_name].search_count(domain, limit=1):
                raise ValidationError(self.env._("The barcode is already assigned to a %s.", label))
