from odoo import fields, models


class ResPartner(models.Model):
    _inherit = 'res.partner'

    repair_order_count = fields.Integer(
        string="Repair Order Count",
        compute='_compute_repair_order_count',
    )

    def _compute_repair_order_count(self):
        self.repair_order_count = 0
        if not self.env.user.has_group('stock.group_stock_user'):
            return

        repair_order_groups = self.env['repair.order']._read_group(
            domain=[('partner_id', 'child_of', self.ids)],
            groupby=['partner_id'],
            aggregates=['__count'],
        )

        for partner, count in repair_order_groups:
            while partner:
                if partner.id in self._ids:
                    partner.repair_order_count += count
                partner = partner.parent_id

    def action_view_repair_orders(self):
        self.ensure_one()
        action = self.env['ir.actions.act_window']._for_xml_id('repair.action_repair_order_tree')
        action['context'] = {'default_partner_id': self.id}
        if self.repair_order_count == 1:
            action['views'] = [(False, 'form')]
            repair_order_id = self.env['repair.order'].search_fetch(
                [('partner_id', 'child_of', self.ids)],
                ['id'],
            )
            action['res_id'] = repair_order_id.id
        else:
            action['domain'] = [('partner_id', 'child_of', self.id)]
        return action
