import { Plugin } from "@html_editor/plugin";
import { registry } from "@web/core/registry";
import { BuilderAction } from "@html_builder/core/builder_action";
import { BaseOptionComponent } from "@html_builder/core/utils";
import { reactive, useState } from "@web/owl2/utils";
import { onWillStart } from "@odoo/owl";

export class SpecificationsOption extends BaseOptionComponent {
    static template = "website_sale.SpecificationsOption";
    static selector = "#product_full_spec .o_wsale_specss";
    static editableOnly = false;
    static dependencies = ["specificationsOption"];
    static title = ("Specifications");

    setup() {
        super.setup();
        const { loadSpecs, getExtraFields } = this.dependencies.specificationsOption;

        this.state = useState({
            fields: [],
            categories: [],
        });

        this.extraFields = useState(getExtraFields());

        onWillStart(async () => {
            const data = await loadSpecs();
            this.state.fields = data.fields;
            this.state.categories = data.categories;
        });
    }
}

class SpecificationsPlugin extends Plugin {
    static id = "specificationsOption";
    static shared = ["loadSpecs", "getExtraFields"];

    resources = {
        builder_options: [SpecificationsOption],
        builder_actions: {
            AddSpecFieldAction,
            RemoveSpecFieldAction,
        },
    };

    setup() {
        this._extraFields = reactive([]);
    }

    getExtraFields() {
        return this._extraFields;
    }

    _getProductTemplateId() {
        const el = this.document.querySelector(
            '[data-oe-model="product.template"][data-oe-id]'
        );
        return el ? parseInt(el.getAttribute("data-oe-id")) : null;
    }

    async loadSpecs() {
        if (!this._cache) {
            const productTmplId = this._getProductTemplateId();
            const [fields, categories, extraFields] = await Promise.all([
                this.services.orm.searchRead(
                    "ir.model.fields",
                    [
                        ["model", "=", "product.template"],
                        ["ttype", "in", ["char", "binary"]],
                    ],
                    ["id", "name", "field_description"]
                ),
                this.services.orm.searchRead(
                    "product.attribute.category",
                    [],
                    ["id", "name"]
                ),
                productTmplId
                    ? this.services.orm.searchRead(
                        "website.sale.extra.field",
                        [["product_tmpl_id", "=", productTmplId]],
                        ["id", "field_id", "category_id", "label", "name"]
                    )
                    : Promise.resolve([]),
            ]);

            this._cache = { fields, categories };

            this._extraFields.splice(0, this._extraFields.length, ...extraFields);
        }
        return this._cache;
    }
}

class AddSpecFieldAction extends BuilderAction {
    static id = "addSpecField";
    static dependencies = ["specificationsOption", "builderOptions"];

    setup() {
        this.canTimeout = false;
        this.reload = true;
    }

    async apply({ editingElement }) {
        const fieldId = parseInt(editingElement.dataset.pendingFieldId);
        const categoryId = parseInt(editingElement.dataset.pendingCategoryId) || false;

        if (!fieldId) {
            return;
        }

        const productTmplId = parseInt(
            this.document
                .querySelector('[data-oe-model="product.template"][data-oe-id]')
                ?.getAttribute("data-oe-id")
        );
        if (!productTmplId) {
            return;
        }

        const [newId] = await this.services.orm.create("website.sale.extra.field", [{
            product_tmpl_id: productTmplId,
            field_id: fieldId,
            category_id: categoryId,
        }]);

        // Fetch the full record to get label, name, category_id display name.
        const [newRecord] = await this.services.orm.searchRead(
            "website.sale.extra.field",
            [["id", "=", newId]],
            ["id", "field_id", "category_id", "label", "name"]
        );

        // Push into the reactive array — option panel updates instantly.
        const extraFields = this.dependencies.specificationsOption.getExtraFields();
        extraFields.push(newRecord);

        // Clear pending dataset selections.
        delete editingElement.dataset.pendingFieldId;
        delete editingElement.dataset.pendingCategoryId;

        // Tell the builder to reselect this element after reload.
        this.dependencies.builderOptions.setNextTarget(editingElement);
    }
}

class RemoveSpecFieldAction extends BuilderAction {
    static id = "removeSpecField";
    static dependencies = ["specificationsOption", "builderOptions"];

    setup() {
        this.canTimeout = false;
        this.reload = true;
    }

    async apply({ editingElement, value }) {
        const recordId = parseInt(value);
        if (!recordId) {
            return;
        }

        await this.services.orm.unlink("website.sale.extra.field", [recordId]);

        const extraFields = this.dependencies.specificationsOption.getExtraFields();
        const index = extraFields.findIndex((ef) => ef.id === recordId);
        if (index !== -1) {
            extraFields.splice(index, 1);
        }

    }
}

registry
    .category("website-plugins")
    .add(SpecificationsPlugin.id, SpecificationsPlugin);
