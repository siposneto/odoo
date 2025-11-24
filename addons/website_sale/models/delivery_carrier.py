# Part of Odoo. See LICENSE file for full copyright and licensing details.

from datetime import timedelta

from odoo import _, api, fields, models
from odoo.exceptions import UserError
from odoo.tools import OrderedSet
from odoo.tools.date_utils import localized
from odoo.tools.misc import format_date


class DeliveryCarrier(models.Model):
    _name = 'delivery.carrier'
    _inherit = ['delivery.carrier', 'website.published.multi.mixin']

    website_description = fields.Text(
        string="Description for Online Quotations",
        related='product_id.description_sale',
        readonly=False,
    )
    enable_delivery_estimate = fields.Boolean(
        string="Estimated Delivery",
        help="Display estimated date to your customer. Editable if range is defined.",
    )
    delivery_estimate_lead_days = fields.Integer()
    delivery_estimate_range_days = fields.Integer()
    delivery_calendar_id = fields.Many2one(comodel_name='resource.calendar', check_company=True)
    support_pickup_locations = fields.Boolean(compute='_compute_support_pickup_locations')

    def _get_estimate_delivery_days(self):
        """Return the available days defined on the estimated delivery field based on the calendar.

        :returns: list of all available days in the estimated delivery range defined by
                  delivery_estimate_lead_days and delivery_estimate_range_days.
        :rtype: list
        """
        self.ensure_one()
        if self.enable_delivery_estimate:
            # `_attendance_intervals_batch` requires the datetime to be timezoned
            current_date = localized(fields.Datetime.now())
            max_range_days = self.delivery_estimate_lead_days + self.delivery_estimate_range_days
            # Add 30 days as a buffer to account for unavailable days.
            availabilities = self.delivery_calendar_id._attendance_intervals_batch(
                current_date, current_date + timedelta(days=max_range_days + 30)
            )[False]
            available_days = list(
                OrderedSet([availability[0].date().isoformat() for availability in availabilities])
            )
            return available_days[self.delivery_estimate_lead_days : max_range_days + 1]
        return []

    def _format_estimate_delivery_date(self, estimated_date):
        """Format a given estimated date to the MMM d, yyyy format.

        :returns: The formatted date.
        :rtype: str
        """
        return format_date(self.env, estimated_date, date_format='MMM d, yyyy')

    @api.depends('delivery_type')
    def _compute_support_pickup_locations(self):
        for carrier in self:
            carrier.support_pickup_locations = hasattr(carrier, f'{carrier.delivery_type}_use_locations') and getattr(carrier, f'{carrier.delivery_type}_use_locations')

    def _get_pickup_locations(self, zip_code=None, country=None, **kwargs):
        """
        Return the pickup locations of the delivery method close to a given zip code.

        Use provided `zip_code` and `country` or the order's delivery address to determine the zip
        code and the country to use.

        Note: self.ensure_one()

        :param int zip_code: The zip code to look up to, optional.
        :param res.country country: The country to look up to, required if `zip_code` is provided.
        :return: The close pickup locations data.
        :rtype: dict
        """
        self.ensure_one()
        partner_address = self.env['res.partner']
        if country:
            partner_address = self.env['res.partner'].new({
                'active': False,
                'country_id': country.id,
                'zip': zip_code,
            })
        try:
            error = {'error': _("No pick-up points are available for this delivery address.")}
            function_name = f'_{self.delivery_type}_get_close_locations'
            if not hasattr(self, function_name):
                return error
            pickup_locations = getattr(self, function_name)(partner_address, **kwargs)
            if not pickup_locations:
                return error
            return {'pickup_locations': pickup_locations}
        except UserError as e:
            return {'error': str(e)}

    @api.model
    def rate_shipment_for_order(self, carrier_id, order_id):
        """Rate shipment wrapper for RPC calls that pass IDs instead of records.

        :param int carrier_id: ID of delivery.carrier
        :param int order_id: ID of sale.order
        :returns: dict with rate_shipment result
        """
        carrier = self.browse(carrier_id)
        order = self.env['sale.order'].browse(order_id)
        return carrier.rate_shipment(order)
