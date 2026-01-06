from odoo.tests import TransactionCase

from odoo.addons.populate.generators import Eval


class TestEvalGenerator(TransactionCase):

    def setUp(self):
        super().setUp()
        test_product_model = self.env['test_populate.product']
        self.name_field = test_product_model._fields['name']
        self.price_field = test_product_model._fields['price']

    def test_eval_generator(self):
        generator = Eval(field=self.name_field, env=self.env, expr='"Test Product"')

        values = [next(generator) for _ in range(10)]

        self.assertTrue(all(val == "Test Product" for val in values))

    def test_eval_generator_numeric(self):
        generator = Eval(field=self.price_field, env=self.env, expr='99.99')

        value = next(generator)
        self.assertEqual(value, 99.99)

    def test_eval_generator_simple_expression(self):
        generator = Eval(field=self.price_field, env=self.env, expr='42 + 69 if True else 420')

        value = next(generator)
        self.assertEqual(value, 111)

    def test_eval_generator_dynamic_with_depends(self):
        generator = Eval(
            field=self.price_field,
            env=self.env,
            expr='price * 2',
            valid_fields=['price'],
        )

        value = generator.send({'price': 50.0})
        self.assertEqual(value, 100.0)

    def test_eval_generator_dynamic_with_multiple_names(self):
        generator = Eval(
            field=self.price_field,
            env=self.env,
            expr='price * stock',
            valid_fields=['price', 'stock'],
        )

        value = generator.send({'price': 10.0, 'stock': 5})
        self.assertEqual(value, 50.0)

    def test_eval_generator_dynamic_correct_name_mapping(self):
        generator = Eval(
            field=self.name_field,
            env=self.env,
            expr="first.lower() + ' ' + second.upper()",
            valid_fields=['first', 'second'],
        )

        name = 'A Product'
        category = 'A Category'
        value = generator.send({'first': name, 'second': category})
        self.assertEqual(value, name.lower() + ' ' + category.upper())

    def test_eval_generator_dynamic_no_accept_lambda(self):
        with self.assertRaises(ValueError):
            Eval(field=self.name_field, env=self.env, expr='lambda x: 42')

    def test_static_generator_unique_raises_error(self):
        with self.assertRaises(ValueError) as cm:
            Eval(field=self.name_field, env=self.env, expr='"Static Value"', unique=True)

        self.assertIn("Eval returns the same value", str(cm.exception))


class TestEvalGeneratorContext(TransactionCase):

    def setUp(self):
        super().setUp()
        self.product_model = self.env['test_populate.product']
        self.name_field = self.product_model._fields['name']
        self.price_field = self.product_model._fields['price']
        self.supplier_field = self.product_model._fields['supplier_id']
        self.tag_ids_field = self.product_model._fields['tag_ids']
        self.stock_field = self.product_model._fields['stock_quantity']

    def test_eval_context_env_available(self):
        generator = Eval(
            field=self.name_field,
            env=self.env,
            expr='env["test_populate.product"]._name',
        )
        value = next(generator)
        self.assertEqual(value, 'test_populate.product')

    def test_eval_context_model_available(self):
        generator = Eval(
            field=self.name_field,
            env=self.env,
            expr='model._name',
        )
        value = next(generator)
        self.assertEqual(value, 'test_populate.product')

    def test_eval_context_command_available(self):
        generator = Eval(
            field=self.tag_ids_field,
            env=self.env,
            expr='[Command.set([1, 2, 3])]',
        )
        value = next(generator)
        self.assertEqual(value, [(6, 0, [1, 2, 3])])

    def test_eval_context_names_not_treated_as_depends(self):
        generator = Eval(
            field=self.name_field,
            env=self.env,
            expr='model._name',
        )
        # `model` is provided by the eval context, not a field dependency
        self.assertTrue(generator.is_static)
        self.assertFalse(generator.depends)

    def test_eval_context_env_not_a_dependency(self):
        generator = Eval(
            field=self.stock_field,
            env=self.env,
            expr='env["test_populate.product"].search_count([])',
        )
        self.assertTrue(generator.is_static)
        self.assertFalse(generator.depends)

    def test_eval_context_command_not_a_dependency(self):
        generator = Eval(
            field=self.tag_ids_field,
            env=self.env,
            expr='[Command.clear()]',
        )
        self.assertTrue(generator.is_static)
        self.assertFalse(generator.depends)

    def test_eval_context_mixed_with_field_depends(self):
        generator = Eval(
            field=self.name_field,
            env=self.env,
            expr='model._name + "_" + str(price)',
            valid_fields=['price'],
        )
        # `model` comes from eval context, `price` is a real field dependency
        self.assertTrue(generator.is_dynamic)
        self.assertEqual(generator.depends, ['price'])
        self.assertNotIn('model', generator.depends)

        value = generator.send({'price': 42.0})
        self.assertEqual(value, 'test_populate.product_42.0')
