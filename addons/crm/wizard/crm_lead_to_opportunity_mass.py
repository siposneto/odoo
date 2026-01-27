# -*- coding: utf-8 -*-
# Part of Odoo. See LICENSE file for full copyright and licensing details.

from odoo import api, fields, models, _
from odoo.exceptions import UserError


class CrmLead2opportunityPartnerMass(models.TransientModel):
    _name = 'crm.lead2opportunity.partner.mass'
    _description = 'Convert Lead to Opportunity (in mass)'

    link_to_matching_customer = fields.Boolean(string="Link to matching customers",
        help="If a matching customer exists in the database, this lead will be linked to them, or create a new one. "
             "If disabled, the lead will not be linked to a customer.")
    # The number of leads from the selected `active_ids` which have any duplicates
    leads_with_duplicates_count = fields.Integer(string='Duplicated leads', compute='_compute_duplicated_lead_ids',
        store=True, compute_sudo=False)
    # All the found duplicates - displayed when using deduplicate
    duplicated_lead_ids = fields.Many2many(
        'crm.lead', context={'active_test': False}, compute='_compute_duplicated_lead_ids',
        store=True, compute_sudo=False, readonly=False)
    # Matching opportunities, displayed when using convert_and_merge
    duplicated_opportunity_ids = fields.Many2many(
        'crm.lead', 'lead2opp_mass_duplicate_opportunities_rel', 'wizard_id', 'lead_id',
        context={'active_test': False}, compute='_compute_duplicated_lead_ids',
        store=True, compute_sudo=False, readonly=False)
    force_assignment = fields.Boolean('Force assignment',
        help='If checked, forces salesman to be updated on updated opportunities even if already set.')
    lead_with_duplicates_message = fields.Char('Lead Count Message', compute='_compute_lead_count_message')
    lead_tomerge_ids = fields.Many2many(
        'crm.lead', 'crm_convert_lead_mass_lead_rel',
        string='Active Leads', context={'active_test': False},
        default=lambda self: self._default_lead_tomerge_ids()
    )
    name = fields.Selection([
        ('convert', 'Convert to Opportunities'),
        ('convert_and_merge', 'Convert & Merge with Opportunities'),
        ('deduplicate', 'Deduplicate leads')
    ], 'Conversion Action', default='convert', readonly=False)
    team_id = fields.Many2one('crm.team', 'Sales Team', compute='_compute_team_id',
        readonly=False, store=True, compute_sudo=False)
    user_ids = fields.Many2many('res.users', string='Salespersons')

    def _default_lead_tomerge_ids(self):
        ids = self.env.context.get('active_ids', [])
        leads = self.env['crm.lead'].browse(ids)
        for lead in leads:
            if lead.probability == 100 or not lead.active:
                raise UserError(_("Closed/Dead leads cannot be converted into opportunities."))

        return ids

    @api.depends('lead_tomerge_ids')
    def _compute_lead_count_message(self):
        for convert in self:
            convert.lead_with_duplicates_message = _(
                'Found potential duplicates for %(duplicate_count)s of the leads you have selected. '
                'Choose a "Convert & Merge" or "Deduplicate" option to clean your data before converting.',
                duplicate_count=convert.leads_with_duplicates_count)

    @api.depends('user_ids')
    def _compute_team_id(self):
        """ When changing the user, also set a team_id or restrict team id
        to the ones user_id is member of. """
        for convert in self:
            # setting users as void should not trigger a new team computation
            if not convert.user_ids:
                continue
            user = convert.user_ids and convert.user_ids[0] or self.env.user
            if convert.team_id and user in convert.team_id.member_ids | convert.team_id.user_id:
                continue
            team = self.env['crm.team']._get_default_team_id(user_id=user.ids[0], domain=None)
            convert.team_id = team.id

    @api.depends('lead_tomerge_ids')
    def _compute_duplicated_lead_ids(self):
        for convert in self:
            leads_with_duplicates_count = 0
            all_duplicates = self.env['crm.lead']
            duplicate_opportunities = self.env['crm.lead']
            for lead in convert.lead_tomerge_ids:
                duplicate_leads = self.env['crm.lead']._get_lead_duplicates(
                    partner=lead.partner_id,
                    email=lead.partner_id and lead.partner_id.email or lead.email_from,
                    include_lost=False)
                if len(duplicate_leads) > 1:
                    leads_with_duplicates_count += 1
                    all_duplicates += duplicate_leads
                    duplicate_opportunities += duplicate_leads.filtered(lambda l: l.type == 'opportunity')

            convert.leads_with_duplicates_count = leads_with_duplicates_count
            convert.duplicated_lead_ids = all_duplicates.ids
            convert.duplicated_opportunity_ids = duplicate_opportunities.ids

    @api.onchange('duplicated_lead_ids')
    def _onchange_duplicated_lead_ids(self):
        if not self.duplicated_lead_ids:
            self.name = 'convert'

    @api.onchange('duplicated_opportunity_ids')
    def _onchange_duplicated_opportunity_ids(self):
        if not self.duplicated_opportunity_ids:
            self.name = 'convert'

    def action_apply(self):
        if self.name == 'deduplicate':
            result_records = self._action_deduplicate()
        elif self.name == 'convert_and_merge':
            result_records = self._action_convert_and_merge()
        else:
            result_records = self._action_convert()

        return result_records.redirect_lead_opportunity_view()

    def _action_deduplicate(self):
        """Convert and deduplicate leads, returning the result opportunity."""
        merged_lead_ids = set()
        remaining_lead_ids = set()

        for lead in self.lead_tomerge_ids:
            if lead.id not in merged_lead_ids:
                # Because we don't store a mapping of each lead to it's duplicate, we recompute the duplicates
                # when the user submits the form. To apply the user's changes, we perform a union with the stored list
                # from which the user can remove records
                duplicated_leads = self.env['crm.lead']._get_lead_duplicates(
                    partner=lead.partner_id,
                    email=lead.partner_id.email or lead.email_from,
                    include_lost=False
                ) & self.duplicated_lead_ids
                if len(duplicated_leads) > 1:
                    lead = duplicated_leads.merge_opportunity()
                    merged_lead_ids.update(duplicated_leads.ids)
                    remaining_lead_ids.add(lead.id)

        # rebuild list of lead IDS, following given order
        final_ids = [lead_id for lead_id in self.lead_tomerge_ids.ids if lead_id not in merged_lead_ids]
        final_ids += [lead_id for lead_id in remaining_lead_ids if lead_id not in final_ids]
        return self.env['crm.lead'].browse(final_ids)

    def _action_convert_and_merge(self):
        """Convert all selected leads, if any of them have a matching existing opportunity,
        merge it and return the result opportunity."""
        merge_result_opportunity_ids = self.env['crm.lead']
        leads_without_opportunity_ids = self.env['crm.lead']

        for lead in self.lead_tomerge_ids:
            if lead.id in merge_result_opportunity_ids.ids:
                continue

            # Because we don't store a mapping of each opportunity to it's duplicate, we recompute the duplicates
            # when the user submits the form. To apply the user's changes, we perform a union with the stored list
            # from which the user can remove records
            duplicate_opportunities = self.env['crm.lead']._get_lead_duplicates(
                partner=lead.partner_id,
                email=lead.partner_id and lead.partner_id.email or lead.email_from,
                include_lost=False
            ).filtered(lambda l: l.type == 'opportunity') & self.duplicated_opportunity_ids

            # Merge with first matching existing opportunity
            if len(duplicate_opportunities) != 0:
                merge_result_opportunity_ids += (duplicate_opportunities[0] + lead).merge_opportunity()
            else:
                merge_result_opportunity_ids += lead
                leads_without_opportunity_ids += lead

        # Convert leads that weren't merged with opportunities
        self._convert_and_allocate(leads_without_opportunity_ids)

        return merge_result_opportunity_ids[0]

    def _action_convert(self):
        self._convert_and_allocate(self.lead_tomerge_ids)
        return self.lead_tomerge_ids[0]

    def _convert_and_allocate(self, leads):
        for lead in leads:
            if lead.active:
                self._convert_handle_partner(lead, lead.partner_id.id)
                lead.convert_opportunity(lead.partner_id, user_ids=False, team_id=False)

        if self.user_ids:
            leads_to_allocate = leads if self.force_assignment else leads.filtered(lambda l: not l.user_id)
            leads_to_allocate._handle_salesmen_assignment(self.user_ids.ids, team_id=self.team_id.id)

    def _convert_handle_partner(self, lead, partner_id):
        if self.link_to_matching_customer:
            partner_id = lead._find_matching_partner().id

        lead._handle_partner_assignment(
            force_partner_id=partner_id,
            create_missing=self.link_to_matching_customer,
        )
