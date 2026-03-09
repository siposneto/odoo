import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";
import { WarningDialog } from "@web/core/errors/error_dialogs";

import { PaymentScreen } from "@point_of_sale/app/screens/payment_screen/payment_screen";

patch(PaymentScreen.prototype, {
    // @Override
    async validateOrder() {
        if (this.pos.company.l10n_jo_edi_demo_mode) {
            this.dialog.add(WarningDialog, {
                title: _t("Odoo Warning"),
                message: _t(
                    "Demo mode is enabled:" +
                        "\na. To synchronise this order with JoFotara, please change the JoFotara State to 'To Send' by accessing " +
                        "Orders > Select the Order > Details > Extra Info or by going to Backend > Orders > Select the Order > Extra Info. " +
                        "Subsequently, please uncheck the Demo Mode by going to Accounting > Configuration > Settings > Demo Mode " +
                        "before trying again by clicking the JoFotara button on the top on the Order. " +
                        "\nb. To revert this order, please go to Orders > Select the Order > Refund or create a Return from the backend by " +
                        "going to Orders > Select the Order > Return."
                ),
            });
        }
        return await super.validateOrder();
    },
});
