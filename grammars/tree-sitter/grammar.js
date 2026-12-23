const PREC = {
	COMMA: -1,
	DECLARATION: 1,
	ASSIGN: 0,
	OBJECT: 1,
	TERNARY: 1,
	OR: 2,
	AND: 3,
	EQUALITY: 4,
	REL: 5,
	PLUS: 6,
	TIMES: 7,
	EXP: 8,
	TYPEOF: 9,
	DELETE: 9,
	VOID: 9,
	NOT: 10,
	NEG: 11,
	INC: 12,
	CALL: 13,
	NEW: 14,
	MEMBER: 15,
};

// Every type operator binds tighter than `as` and `satisfies` (PREC.REL), so
// the type after them is read whole, as TypeScript reads it: `x as A | B[]` is
// `x as (A | B[])`, not `(x as A) | B` and then an index.
const TYPE_PREC = {
	UNION: PREC.REL + 1,
	INTERSECTION: PREC.REL + 2,
	OPERATOR: PREC.REL + 3,
	POSTFIX: PREC.REL + 4,
};

// A name's first character and the ones after it: anything but whitespace,
// a digit (first) or punctuation, or a Unicode escape (see `identifier`).
const IDENTIFIER_START =
	/[^\x00-\x1F\s\p{Zs}0-9:;`"'@#.,|^&<=>+\-*/\\%?!~()\[\]{}\uFEFF\u2060\u200B]|\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}/;
const IDENTIFIER_PART =
	/[^\x00-\x1F\s\p{Zs}:;`"'@#.,|^&<=>+\-*/\\%?!~()\[\]{}\uFEFF\u2060\u200B]|\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}/;

module.exports = grammar({
	name: 'tsrx',

	externals: ($) => [
		$._automatic_semicolon,
		$._template_chars,
		$._ternary_qmark,
		$.jsx_text,
		$._script_content,
		$._style_content,
		// The scanner reads these only where they are keywords, as the compiler
		// does (see `scan_component_word`). Everywhere else they are names.
		$._component,
		$._renders,
		$._renders_optional,
		$._renders_many,
	],

	extras: ($) => [/\s/, $.comment],

	supertypes: ($) => [$.statement, $.declaration, $.expression, $.primary_expression, $.pattern],

	inline: ($) => [
		$._formal_parameter,
		$.statement,
		$._expression_statement_expression,
		$._expression_statement_primary_expression,
		$._semicolon,
		$._reserved_identifier,
		$._using_identifier,
		$._jsx_attribute,
		$._jsx_child,
		$._jsx_attribute_value,
		$._jsx_statement_container_statement,
		$._jsx_statement_container_output,
		$._jsx_statement_container_trailing_style,
	],

	word: ($) => $.identifier,

	conflicts: ($) => [
		[$.primary_expression, $.pattern],
		[$.primary_expression, $.object],
		[$.array_pattern, $.array],
		[$.object_pattern, $.object],
		[$.statement_block, $.object],
		[$.statement_block, $.object, $.jsx_expression],
		[$.object, $.jsx_expression],
		[$.method_definition, $.arrow_function],
		[$.arrow_function, $.property_name],
		[$.shorthand_property_identifier, $.shorthand_property_identifier_pattern],
		[
			$.primary_expression,
			$.shorthand_property_identifier,
			$.shorthand_property_identifier_pattern,
		],
		[$.labeled_statement, $.arrow_function, $.property_name],
		[$.primary_expression, $.property_name],
		[$.assignment_expression, $.shorthand_property_identifier_pattern],
		[$.import_statement],
		[$.required_parameter, $.primary_expression],
		[$.pattern, $.assignment_expression],
		[$.jsx_element_name, $.jsx_non_namespaced_element_name],
		[$.jsx_element_name, $.type_parameter],
		[$.primary_expression, $.jsx_element_name],
		[$.primary_expression, $.jsx_member_name],
		[$.primary_expression, $.jsx_element],
		[$.rest_pattern, $.primary_expression],
		[$.variable_declaration, $.lexical_declaration],
		[$.field_definition, $.method_definition],
		[$.type, $.type_identifier],
		[$.type, $.type_identifier, $.generic_type],
		[$.type, $.type_identifier, $.nested_type_identifier],
		[$.type, $.generic_type],
		[$.type, $.nested_type_identifier],
		[$.class_declaration, $.class_expression],
		[$.primary_expression, $.literal_type],
		[$.primary_expression, $.type, $.type_identifier],
		[$.primary_expression, $.generic_type],
		[$.primary_expression, $.nested_type_identifier],
		[$.primary_expression, $.type_query],
		[$.arrow_function, $.type, $.type_identifier],
		[$.primary_expression, $.arrow_function],
		[$.fragment_declaration],
		[$.computed_property_name, $.array],
		[$.assignment_expression, $.initializer],
		[$.do_statement],
		[$.component_statement, $.primary_expression],
		[$.expression_statement, $.component_statement],
		[$.function_declaration, $.function_expression],
		[$.required_parameter, $.type, $.type_identifier],
		[$.statement_block, $.object, $.object_type],
		[$.object, $.object_type],
		[$.method_definition, $.property_signature],
		[$.method_definition, $.method_signature],
		[$.method_definition, $.method_signature, $.index_signature, $.property_signature],
		[$.method_definition, $.method_signature, $.property_signature],
		[$.required_parameter, $.primary_expression, $.type, $.type_identifier],
		[$.pattern, $.primary_expression, $.type, $.type_identifier],
		[$.primary_expression, $.jsx_element_name, $.type_parameter],
		[$.spread_element, $.jsx_expression],
		[$.if_statement],
		[$.switch_default],
		[$.switch_case],
		[$.object_pattern, $.object_type],
		[$.object_pattern, $.object, $.object_type],
		[$.pattern, $.type, $.type_identifier],
		[$.for_in_statement, $.primary_expression],
		[$.jsx_template_block, $.primary_expression],
		[$.jsx_template_block],
		[$.statement_block, $.jsx_expression],
		[$.statement_block, $.component_statement],
		[$.declaration, $.component_statement],
		[$.jsx_statement_container, $.primary_expression],
		[$.declaration, $.jsx_statement_container],
		[$.jsx_statement_container, $.object],
		[$.jsx_try_expression],
		[$.jsx_element_name, $.jsx_non_namespaced_element_name, $.type_parameter],
		[$.expression, $._type_arguments_callee],
		[$.template_string, $.template_literal_type],
	],

	rules: {
		program: ($) => seq(optional($.hash_bang_line), repeat($.statement)),

		hash_bang_line: ($) => /#!.*/,

		export_statement: ($) =>
			choice(
				seq(
					'export',
					choice(
						seq('*', $.from_clause),
						seq($.namespace_export, $.from_clause),
						seq($.export_clause, optional($.from_clause)),
						seq('default', choice($.declaration, seq($.expression, $._semicolon))),
						$.declaration,
					),
					$._semicolon,
				),
				seq(
					'export',
					'type',
					choice(seq('*', $.from_clause), seq($.export_clause, optional($.from_clause))),
					$._semicolon,
				),
			),

		namespace_export: ($) => seq('*', 'as', $.identifier),

		export_clause: ($) => seq('{', commaSep($.export_specifier), optional(','), '}'),

		export_specifier: ($) =>
			seq(
				optional('type'),
				field('name', $.identifier),
				optional(seq('as', field('alias', $.identifier))),
			),

		import_statement: ($) =>
			seq(
				'import',
				optional('type'),
				choice(seq($.import_clause, $.from_clause), $.string),
				optional($._semicolon),
			),

		import_clause: ($) =>
			choice(
				$.namespace_import,
				$.named_imports,
				seq($.identifier, optional(seq(',', choice($.namespace_import, $.named_imports)))),
			),

		from_clause: ($) => seq('from', choice($.string, $.identifier)),

		namespace_import: ($) => seq('*', 'as', $.identifier),

		named_imports: ($) => seq('{', commaSep($.import_specifier), optional(','), '}'),

		import_specifier: ($) =>
			seq(
				optional('type'),
				field('name', choice($.identifier, $.string)),
				optional(seq('as', field('alias', $.identifier))),
			),

		statement: ($) =>
			choice(
				$.export_statement,
				$.import_statement,
				$.declaration,
				$.module_declaration,
				$.expression_statement,
				$.if_statement,
				$.switch_statement,
				$.for_statement,
				$.for_in_statement,
				$.for_of_statement,
				$.while_statement,
				$.do_statement,
				$.try_statement,
				$.return_statement,
				$.throw_statement,
				$.break_statement,
				$.continue_statement,
				$.debugger_statement,
				$.labeled_statement,
				$.empty_statement,
				$.statement_block,
			),

		expression_statement: ($) => seq($._expression_statement_expression, $._semicolon),

		_expression_statement_expression: ($) =>
			choice(
				$._expression_statement_primary_expression,
				$.satisfies_expression,
				$.assignment_expression,
				$.augmented_assignment_expression,
				$.await_expression,
				$.unary_expression,
				$.binary_expression,
				$.ternary_expression,
				$.update_expression,
				$.new_expression,
				$.yield_expression,
				$.parenthesized_expression,
				$.as_expression,
			),

		_expression_statement_primary_expression: ($) =>
			choice(
				$.non_null_expression,
				$.this,
				$.super,
				$.identifier,
				$._reserved_identifier,
				$._using_identifier,
				$.number,
				$.string,
				$.template_string,
				$.regex,
				$.true,
				$.false,
				$.null,
				$.undefined,
				$.object,
				$.array,
				$.arrow_function,
				$.call_expression,
				$.member_expression,
				$.subscript_expression,
				$.jsx_element,
				$.jsx_fragment,
				$.jsx_self_closing_element,
				$.jsx_statement_container,
				$.jsx_if_expression,
				$.jsx_for_expression,
				$.jsx_switch_expression,
				$.jsx_try_expression,
			),

		variable_declaration: ($) =>
			seq(choice('var', 'let', 'const'), commaSep1($.variable_declarator), $._semicolon),

		variable_declarator: ($) =>
			seq(
				field('name', choice($.identifier, $._destructuring_pattern)),
				optional($._type_annotation),
				optional($.initializer),
			),

		lexical_declaration: ($) =>
			seq(choice('let', 'const'), commaSep1($.variable_declarator), $._semicolon),

		// `using` and `await using` declarations (TypeScript 5.2), named as in
		// tree-sitter-javascript. They bind identifiers only, never patterns, so
		// `using [i]` stays an index into a variable named `using`.
		using_declaration: ($) =>
			seq(
				choice('using', seq('await', 'using')),
				commaSep1(alias($._using_declarator, $.variable_declarator)),
				$._semicolon,
			),

		_using_declarator: ($) =>
			seq(field('name', $.identifier), optional($._type_annotation), optional($.initializer)),

		statement_block: ($) => seq('{', repeat($.statement), '}'),

		if_statement: ($) =>
			seq(
				'if',
				field('condition', $.parenthesized_expression),
				field('consequence', $.statement),
				optional(seq('else', field('alternative', $.statement))),
			),

		switch_statement: ($) =>
			seq('switch', field('value', $.parenthesized_expression), field('body', $.switch_body)),

		switch_body: ($) => seq('{', repeat(choice($.switch_case, $.switch_default)), '}'),

		switch_case: ($) => seq('case', field('value', $.expression), ':', repeat($.statement)),

		switch_default: ($) => seq('default', ':', repeat($.statement)),

		for_statement: ($) =>
			seq(
				'for',
				optional('await'),
				'(',
				field(
					'initializer',
					choice(
						$.lexical_declaration,
						$.variable_declaration,
						$.expression_statement,
						$.empty_statement,
					),
				),
				field('condition', choice($.expression_statement, $.empty_statement)),
				field('increment', optional($.expression)),
				')',
				field('body', $.statement),
			),

		for_in_statement: ($) =>
			seq(
				'for',
				optional('await'),
				'(',
				choice(
					seq(choice('let', 'const', 'var'), choice($._destructuring_pattern, $.identifier)),
					$.identifier,
					$._using_identifier,
				),
				'in',
				field('right', $.expression),
				')',
				field('body', $.statement),
			),

		for_of_statement: ($) =>
			seq(
				'for',
				optional('await'),
				'(',
				choice(
					seq(choice('let', 'const', 'var'), choice($._destructuring_pattern, $.identifier)),
					seq(choice('using', seq('await', 'using')), $.identifier),
					$.identifier,
					$._using_identifier,
				),
				'of',
				field('right', $.expression),
				optional(seq(';', 'index', $.identifier)),
				optional(seq(';', 'key', $.expression)),
				')',
				field('body', $.statement),
			),

		while_statement: ($) =>
			seq('while', field('condition', $.parenthesized_expression), field('body', $.statement)),

		do_statement: ($) =>
			seq(
				'do',
				field('body', $.statement),
				'while',
				field('condition', $.parenthesized_expression),
				optional($._semicolon),
			),

		try_statement: ($) =>
			seq(
				'try',
				field('body', $.statement_block),
				optional(field('pending', $.pending_clause)),
				optional(field('handler', $.catch_clause)),
				optional(field('finalizer', $.finally_clause)),
			),

		pending_clause: ($) => seq('pending', field('body', $.statement_block)),

		catch_clause: ($) =>
			seq(
				'catch',
				optional(
					seq(
						'(',
						field('parameter', choice($.identifier, $._destructuring_pattern)),
						optional($._type_annotation),
						')',
					),
				),
				field('body', $.statement_block),
			),

		finally_clause: ($) => seq('finally', field('body', $.statement_block)),

		return_statement: ($) => seq('return', optional($.expression), $._semicolon),

		throw_statement: ($) => seq('throw', $.expression, $._semicolon),

		break_statement: ($) => seq('break', optional($.identifier), $._semicolon),

		continue_statement: ($) => seq('continue', optional($.identifier), $._semicolon),

		debugger_statement: ($) => seq('debugger', $._semicolon),

		labeled_statement: ($) =>
			prec.dynamic(
				-1,
				seq(
					field('label', choice($.identifier, $._using_identifier)),
					':',
					field('body', $.statement),
				),
			),

		empty_statement: ($) => ';',

		declaration: ($) =>
			choice(
				$.function_declaration,
				$.component_declaration,
				$.fragment_declaration,
				$.class_declaration,
				$.lexical_declaration,
				$.variable_declaration,
				$.using_declaration,
				$.interface_declaration,
				$.type_alias_declaration,
			),

		// `component Name<T>(prop: Type, …) renders Other { … }`, as in Flow.
		component_declaration: ($) =>
			seq(
				alias($._component, 'component'),
				field('name', $.identifier),
				optional(field('type_parameters', $.type_parameters)),
				field('parameters', alias($._component_parameters, $.formal_parameters)),
				optional(field('renders', alias($._renders_clause, $.renders_type))),
				field('body', choice($.statement_block, $.jsx_statement_container)),
			),

		_component_parameters: ($) =>
			seq(
				'(',
				commaSep(choice(alias($._component_parameter, $.required_parameter), $.rest_parameter)),
				optional(','),
				')',
			),

		// One prop, and with `as` what the component calls it: `title: string`,
		// `'data-x' as id: string`, `range as { min, max }: Range`.
		_component_parameter: ($) =>
			seq(
				choice(
					field('pattern', $.identifier),
					seq(
						field('name', choice($.identifier, $.string)),
						'as',
						field('pattern', choice($.identifier, $._destructuring_pattern)),
					),
				),
				optional('?'),
				optional($._type_annotation),
				optional($.initializer),
			),

		// After the parameters, `renders` can only start the render type, so what it
		// takes may be on the next line, unlike in a type (see `renders_type`).
		_renders_clause: ($) =>
			prec.right(
				TYPE_PREC.OPERATOR,
				seq(field('operator', choice('renders', 'renders?', 'renders*')), $.type),
			),

		fragment_declaration: ($) =>
			prec.left(
				PREC.DECLARATION,
				seq(
					optional('export'),
					optional('default'),
					'fragment',
					optional(field('name', $.identifier)),
					optional(field('type_parameters', $.type_parameters)),
					field('parameters', $.formal_parameters),
					optional($._type_annotation),
					field('body', $.component_body),
				),
			),

		component_body: ($) => seq('{', repeat($.component_statement), '}'),

		component_statement: ($) =>
			choice(
				$.jsx_element,
				$.jsx_fragment,
				$.jsx_self_closing_element,
				$.jsx_statement_container,
				$.jsx_if_expression,
				$.jsx_for_expression,
				$.jsx_switch_expression,
				$.jsx_try_expression,
				prec(2, $.style_element),
				prec(2, $.script_element),
				$.variable_declaration,
				$.lexical_declaration,
				$.using_declaration,
				$.function_declaration,
				$.class_declaration,
				$.expression_statement,
				$.if_statement,
				$.switch_statement,
				$.for_statement,
				$.for_in_statement,
				$.for_of_statement,
				$.while_statement,
				$.do_statement,
				$.try_statement,
				$.return_statement,
				$.throw_statement,
				$.break_statement,
				$.continue_statement,
				$.debugger_statement,
				$.empty_statement,
			),

		// `<style>` blocks are setup statements of the enclosing template scope, so
		// they may sit anywhere among the statements before the output node (and,
		// via `_jsx_statement_container_trailing_style`, after it).
		_jsx_statement_container_statement: ($) =>
			choice(
				prec(2, $.style_element),
				$.export_statement,
				$.import_statement,
				$.declaration,
				$.module_declaration,
				$.variable_declaration,
				$.lexical_declaration,
				$.using_declaration,
				$.function_declaration,
				$.class_declaration,
				$._jsx_statement_container_expression_statement,
				$.if_statement,
				$.switch_statement,
				$.for_statement,
				$.for_in_statement,
				$.for_of_statement,
				$.while_statement,
				$.do_statement,
				$.try_statement,
				$.return_statement,
				$.throw_statement,
				$.break_statement,
				$.continue_statement,
				$.debugger_statement,
				$.empty_statement,
				$.statement_block,
			),

		_jsx_statement_container_expression_statement: ($) =>
			seq(
				choice(
					$.non_null_expression,
					$.satisfies_expression,
					$.assignment_expression,
					$.augmented_assignment_expression,
					$.await_expression,
					$.unary_expression,
					$.binary_expression,
					$.ternary_expression,
					$.update_expression,
					$.new_expression,
					$.yield_expression,
					$.this,
					$.super,
					$.identifier,
					$._reserved_identifier,
					$._using_identifier,
					$.number,
					$.string,
					$.template_string,
					$.regex,
					$.true,
					$.false,
					$.null,
					$.undefined,
					$.object,
					$.array,
					$.function_expression,
					$.arrow_function,
					$.class_expression,
					$.call_expression,
					$.member_expression,
					$.subscript_expression,
				),
				$._semicolon,
			),

		// The single output node of a template scope. `<style>` is deliberately
		// absent here: a style block is a statement of the scope, so a block that
		// stands alone (or before the output node) is parsed through
		// `_jsx_statement_container_statement`, and blocks after the output node
		// through `_jsx_statement_container_trailing_style`.
		_jsx_statement_container_output: ($) =>
			choice(
				$.jsx_element,
				$.jsx_fragment,
				$.jsx_self_closing_element,
				$.jsx_statement_container,
				$.jsx_if_expression,
				$.jsx_for_expression,
				$.jsx_switch_expression,
				$.jsx_try_expression,
				prec(2, $.script_element),
			),

		_jsx_statement_container_trailing_style: ($) => field('statement', $.style_element),

		jsx_statement_container: ($) =>
			seq(
				'@{',
				repeat(field('statement', $._jsx_statement_container_statement)),
				optional(
					seq(
						field('children', $._jsx_statement_container_output),
						repeat($._jsx_statement_container_trailing_style),
					),
				),
				'}',
			),

		jsx_template_block: ($) =>
			seq(
				'{',
				repeat(field('statement', $._jsx_statement_container_statement)),
				optional(
					seq(
						field('children', $._jsx_statement_container_output),
						repeat($._jsx_statement_container_trailing_style),
					),
				),
				'}',
			),

		_jsx_directive_body: ($) => choice($.jsx_template_block, $._jsx_statement_container_output),

		_jsx_continuation_gap: ($) => $.jsx_text,

		jsx_if_expression: ($) =>
			choice(
				prec.right(
					2,
					seq(
						'@',
						'if',
						field('condition', $.parenthesized_expression),
						field('consequence', $._jsx_directive_body),
						$.jsx_else_clause,
					),
				),
				prec.right(
					1,
					seq(
						'@',
						'if',
						field('condition', $.parenthesized_expression),
						field('consequence', $._jsx_directive_body),
					),
				),
			),

		jsx_else_clause: ($) =>
			prec.right(
				2,
				seq('@else', field('alternative', choice($.jsx_else_if_clause, $._jsx_directive_body))),
			),

		jsx_else_if_clause: ($) =>
			choice(
				prec.right(
					2,
					seq(
						'if',
						field('condition', $.parenthesized_expression),
						field('consequence', $._jsx_directive_body),
						$.jsx_else_clause,
					),
				),
				prec.right(
					1,
					seq(
						'if',
						field('condition', $.parenthesized_expression),
						field('consequence', $._jsx_directive_body),
					),
				),
			),

		jsx_for_expression: ($) =>
			prec.right(
				1,
				seq(
					'@',
					'for',
					optional('await'),
					'(',
					choice(
						seq(
							choice(
								seq(choice('let', 'const', 'var'), choice($._destructuring_pattern, $.identifier)),
								$.identifier,
								$._using_identifier,
							),
							choice('of', 'in'),
						),
						// A `using` declaration can only head a `for…of` loop.
						seq(choice('using', seq('await', 'using')), $.identifier, 'of'),
					),
					field('right', $.expression),
					optional(seq(';', 'index', $.identifier)),
					optional(seq(';', 'key', $.expression)),
					')',
					field('body', $.jsx_template_block),
					optional($._jsx_continuation_gap),
					optional($.jsx_empty_clause),
				),
			),

		jsx_empty_clause: ($) => prec.right(2, seq('@empty', field('empty', $.jsx_template_block))),

		jsx_switch_expression: ($) =>
			prec(
				1,
				seq(
					'@',
					'switch',
					field('value', $.parenthesized_expression),
					field('body', $.jsx_switch_body),
				),
			),

		jsx_switch_body: ($) => seq('{', repeat(choice($.jsx_switch_case, $.jsx_switch_default)), '}'),

		jsx_switch_case: ($) =>
			seq('@case', field('value', $.expression), ':', field('body', $.jsx_template_block)),

		jsx_switch_default: ($) => seq('@default', ':', field('body', $.jsx_template_block)),

		jsx_try_expression: ($) =>
			choice(
				prec.right(
					2,
					seq(
						'@',
						'try',
						field('body', $.jsx_template_block),
						repeat1(
							choice(
								field('pending', $.jsx_pending_clause),
								field('handler', $.jsx_catch_clause),
								field('finalizer', $.jsx_finally_clause),
							),
						),
					),
				),
				prec.right(
					1,
					seq('@', 'try', field('body', $.jsx_template_block), optional($._jsx_continuation_gap)),
				),
			),

		jsx_pending_clause: ($) => prec.right(2, seq('@pending', field('body', $.jsx_template_block))),

		jsx_catch_clause: ($) =>
			prec.right(
				2,
				seq(
					'@catch',
					optional(
						seq(
							'(',
							commaSep1(
								seq(
									field('parameter', choice($.identifier, $._destructuring_pattern)),
									optional($._type_annotation),
								),
							),
							')',
						),
					),
					field('body', $.jsx_template_block),
				),
			),

		jsx_finally_clause: ($) => seq('finally', field('body', $.jsx_template_block)),

		// Raw-text `<style>` element: the body is verbatim CSS (scanned by the
		// external scanner up to `</style>`, so `<` and comments in the CSS stay in
		// it), never template markup. As in the compiler, the closing tag may have
		// whitespace before its `>`; it stays the single `</style>` token either way.
		// The self-closing form (`<style apply={theme} />`) has no body.
		style_element: ($) =>
			prec(
				1,
				seq(
					'<style',
					repeat($._jsx_attribute),
					choice(
						'/>',
						seq(
							'>',
							optional(alias($._style_content, $.raw_text)),
							alias(token(seq('</style', /[\t\n\f\r ]*/, '>')), '</style>'),
						),
					),
				),
			),

		// Raw-text `<script>` element: the body is verbatim JS/TS (scanned by the
		// external scanner up to `</script>`, which may have whitespace before its
		// `>`, as in the compiler), never template markup.
		// The self-closing form (`<script src={...} />`) has no body; it is matched
		// here too because the `<script` literal takes lexical priority over the
		// generic element path.
		script_element: ($) =>
			prec(
				1,
				seq(
					'<',
					'script',
					repeat($._jsx_attribute),
					choice(
						'/>',
						seq('>', optional(alias($._script_content, $.raw_text)), '</', 'script', '>'),
					),
				),
			),

		function_declaration: ($) =>
			prec.dynamic(
				PREC.DECLARATION,
				seq(
					optional('async'),
					'function',
					optional('*'),
					field('name', $.identifier),
					optional(field('type_parameters', $.type_parameters)),
					field('parameters', $.formal_parameters),
					optional($._type_annotation),
					field('body', choice($.statement_block, $.jsx_statement_container)),
				),
			),

		class_declaration: ($) =>
			seq(
				optional('abstract'),
				'class',
				field('name', $.identifier),
				optional(field('type_parameters', $.type_parameters)),
				optional($.class_heritage),
				field('body', $.class_body),
			),

		interface_declaration: ($) =>
			seq(
				'interface',
				field('name', $.type_identifier),
				optional(field('type_parameters', $.type_parameters)),
				optional($.extends_type_clause),
				field('body', $.interface_body),
			),

		extends_type_clause: ($) => seq('extends', commaSep1($.type)),

		// Members are separated by `;`, `,`, or just a newline (via ASI).
		interface_body: ($) =>
			seq(
				'{',
				repeat(
					seq(
						choice($.property_signature, $.method_signature, $.index_signature),
						optional(choice($._semicolon, ',')),
					),
				),
				'}',
			),

		method_signature: ($) =>
			seq(
				optional('readonly'),
				optional(choice('get', 'set')),
				field('name', $.property_name),
				optional('?'),
				optional(field('type_parameters', $.type_parameters)),
				field('parameters', $.formal_parameters),
				optional($._type_annotation),
			),

		index_signature: ($) =>
			seq(
				optional('readonly'),
				'[',
				field('name', $.identifier),
				$._type_annotation,
				']',
				$._type_annotation,
			),

		type_alias_declaration: ($) =>
			seq(
				'type',
				field('name', $.type_identifier),
				optional(field('type_parameters', $.type_parameters)),
				'=',
				field('value', $.type),
				$._semicolon,
			),

		class_heritage: ($) =>
			choice(
				seq('extends', $.expression),
				seq('implements', commaSep1($.type)),
				seq('extends', $.expression, 'implements', commaSep1($.type)),
			),

		class_body: ($) =>
			seq(
				'{',
				repeat(choice($.method_definition, $.field_definition, $.class_static_block, ';')),
				'}',
			),

		class_static_block: ($) => seq('static', $.statement_block),

		field_definition: ($) =>
			seq(
				repeat(choice('static', 'readonly', 'declare', 'abstract', 'override')),
				field('property', $.property_name),
				optional('?'),
				optional($._type_annotation),
				optional($.initializer),
				$._semicolon,
			),

		method_definition: ($) =>
			seq(
				repeat(choice('static', 'async', 'readonly', 'abstract', 'override')),
				optional(choice('get', 'set', '*')),
				field('name', $.property_name),
				optional(field('type_parameters', $.type_parameters)),
				field('parameters', $.formal_parameters),
				optional($._type_annotation),
				field('body', choice($.statement_block, $.jsx_statement_container)),
			),

		formal_parameters: ($) => seq('(', optional(commaSep($._formal_parameter)), optional(','), ')'),

		_formal_parameter: ($) => choice($.required_parameter, $.rest_parameter),

		required_parameter: ($) =>
			seq(
				field('pattern', choice($.identifier, $._using_identifier, $._destructuring_pattern)),
				optional('?'),
				optional($._type_annotation),
				optional($.initializer),
			),

		rest_parameter: ($) =>
			seq('...', choice($.identifier, $._destructuring_pattern), optional($._type_annotation)),

		_destructuring_pattern: ($) => choice($.object_pattern, $.array_pattern),

		object_pattern: ($) =>
			seq(
				'{',
				commaSep(
					choice(
						$.pair_pattern,
						$.rest_pattern,
						$.object_assignment_pattern,
						$.shorthand_property_identifier_pattern,
					),
				),
				optional(','),
				'}',
			),

		pair_pattern: ($) =>
			seq(
				field('key', $.property_name),
				':',
				field('value', choice($.pattern, $.assignment_pattern)),
			),

		rest_pattern: ($) => seq('...', $.identifier),

		object_assignment_pattern: ($) =>
			seq(
				field('left', choice($.shorthand_property_identifier_pattern, $._reserved_identifier)),
				'=',
				field('right', $.expression),
			),

		// An element may be empty, which is a hole (`[a, , b]`) or a trailing
		// comma (`[a,]`), as in tree-sitter-javascript.
		array_pattern: ($) =>
			seq('[', commaSep(optional(choice($.pattern, $.assignment_pattern, $.rest_pattern))), ']'),

		assignment_pattern: ($) => seq(field('left', $.pattern), '=', field('right', $.expression)),

		pattern: ($) =>
			choice($.identifier, $._reserved_identifier, $._using_identifier, $._destructuring_pattern),

		expression: ($) =>
			choice(
				$.primary_expression,
				$.satisfies_expression,
				$.assignment_expression,
				$.augmented_assignment_expression,
				$.await_expression,
				$.unary_expression,
				$.binary_expression,
				$.ternary_expression,
				$.update_expression,
				$.new_expression,
				$.yield_expression,
				$.parenthesized_expression,
				$.as_expression,
			),

		as_expression: ($) => prec.left(PREC.REL, seq($.expression, 'as', choice('const', $.type))),

		satisfies_expression: ($) => prec.left(PREC.REL, seq($.expression, 'satisfies', $.type)),

		non_null_expression: ($) =>
			prec.left(
				PREC.MEMBER,
				seq(choice($.primary_expression, $.parenthesized_expression, $.new_expression), '!'),
			),

		primary_expression: ($) =>
			choice(
				$.non_null_expression,
				$.this,
				$.super,
				$.identifier,
				$._reserved_identifier,
				$._using_identifier,
				$.number,
				$.string,
				$.template_string,
				$.regex,
				$.true,
				$.false,
				$.null,
				$.undefined,
				$.object,
				$.array,
				$.function_expression,
				$.arrow_function,
				$.class_expression,
				$.call_expression,
				$.member_expression,
				$.subscript_expression,
				$.jsx_element,
				$.jsx_fragment,
				$.jsx_self_closing_element,
				$.jsx_statement_container,
				$.jsx_if_expression,
				$.jsx_for_expression,
				$.jsx_switch_expression,
				$.jsx_try_expression,
				// Raw-text elements are values wherever an expression is:
				// `(<style>…</style>)`, `export default <style>…</style>`, a
				// return, an arrow body or an argument, as well as `= <style>`.
				prec(2, $.style_element),
				prec(2, $.script_element),
			),

		module_declaration: ($) =>
			seq('module', field('name', $.identifier), field('body', $.module_body)),

		module_body: ($) => seq('{', repeat($.statement), '}'),

		yield_expression: ($) => prec.right(seq('yield', optional('*'), optional($.expression))),

		await_expression: ($) => prec.left(PREC.CALL, seq('await', $.expression)),

		parenthesized_expression: ($) => seq('(', $.expression, ')'),

		assignment_expression: ($) =>
			prec.right(
				PREC.ASSIGN,
				seq(
					field(
						'left',
						choice(
							$.identifier,
							$._using_identifier,
							$.member_expression,
							$.subscript_expression,
							$.non_null_expression,
							$._destructuring_pattern,
						),
					),
					'=',
					field('right', $.expression),
				),
			),

		augmented_assignment_expression: ($) =>
			prec.right(
				PREC.ASSIGN,
				seq(
					field(
						'left',
						choice(
							$.identifier,
							$._using_identifier,
							$.member_expression,
							$.subscript_expression,
							$.non_null_expression,
						),
					),
					field(
						'operator',
						choice(
							'+=',
							'-=',
							'*=',
							'/=',
							'%=',
							'^=',
							'&=',
							'|=',
							'>>=',
							'>>>=',
							'<<=',
							'**=',
							'&&=',
							'||=',
							'??=',
						),
					),
					field('right', $.expression),
				),
			),

		ternary_expression: ($) =>
			prec.right(
				PREC.TERNARY,
				seq(
					field('condition', $.expression),
					$._ternary_qmark,
					field('consequence', $.expression),
					':',
					field('alternative', $.expression),
				),
			),

		binary_expression: ($) =>
			choice(
				...[
					['&&', PREC.AND],
					['||', PREC.OR],
					['??', PREC.OR],
					['>>', PREC.TIMES],
					['>>>', PREC.TIMES],
					['<<', PREC.TIMES],
					['&', PREC.AND],
					['^', PREC.OR],
					['|', PREC.OR],
					['+', PREC.PLUS],
					['-', PREC.PLUS],
					['*', PREC.TIMES],
					['/', PREC.TIMES],
					['%', PREC.TIMES],
					['**', PREC.EXP],
					['<', PREC.REL],
					['<=', PREC.REL],
					['==', PREC.EQUALITY],
					['===', PREC.EQUALITY],
					['!=', PREC.EQUALITY],
					['!==', PREC.EQUALITY],
					['>=', PREC.REL],
					['>', PREC.REL],
					['instanceof', PREC.REL],
					['in', PREC.REL],
				].map(([operator, precedence]) =>
					prec.left(
						precedence,
						seq(
							field('left', $.expression),
							field('operator', operator),
							field('right', $.expression),
						),
					),
				),
			),

		unary_expression: ($) =>
			prec.left(
				PREC.NOT,
				choice(
					...[
						['!', PREC.NOT],
						['~', PREC.NOT],
						['-', PREC.NEG],
						['+', PREC.NEG],
						['typeof', PREC.TYPEOF],
						['void', PREC.VOID],
						['delete', PREC.DELETE],
					].map(([operator, precedence]) =>
						prec.right(
							precedence,
							seq(field('operator', operator), field('argument', $.expression)),
						),
					),
				),
			),

		update_expression: ($) =>
			prec.left(
				PREC.INC,
				choice(
					seq(field('argument', $.expression), field('operator', choice('++', '--'))),
					seq(field('operator', choice('++', '--')), field('argument', $.expression)),
				),
			),

		// In `f<T>(x)`, TypeScript reads the `<…>` right before a call's arguments
		// as type arguments. The parser keeps that reading and `f < T > (x)` as
		// comparisons until one fails, and takes the call when both parse.
		call_expression: ($) =>
			choice(
				prec(
					PREC.CALL,
					seq(
						field('function', choice($.expression, $.import)),
						field('arguments', choice($.arguments, $.template_string)),
					),
				),
				prec.dynamic(
					1,
					seq(
						field('function', $._type_arguments_callee),
						field('type_arguments', $.type_arguments),
						field('arguments', choice($.arguments, $.template_string)),
					),
				),
			),

		// A call with type arguments has a member, call or other primary
		// expression, a parenthesized expression or a `new` expression as its
		// callee, so a prefix operator applies to the whole call: `!f<T>(x)`
		// negates the call and `await f<T>(x)` awaits it. `(f)<T>(x)` and
		// `new Foo()<T>(x)` call the result.
		_type_arguments_callee: ($) =>
			choice($.primary_expression, $.parenthesized_expression, $.new_expression),

		new_expression: ($) =>
			prec.right(
				PREC.NEW,
				seq(
					'new',
					field('constructor', $.primary_expression),
					optional(field('type_arguments', $.type_arguments)),
					optional(field('arguments', $.arguments)),
				),
			),

		member_expression: ($) =>
			prec(
				PREC.MEMBER,
				seq(
					field('object', choice($.expression, $.primary_expression)),
					choice('.', '?.'),
					field('property', choice($.identifier, $.private_property_identifier)),
				),
			),

		subscript_expression: ($) =>
			prec.right(
				PREC.MEMBER,
				seq(
					field('object', choice($.expression, $.primary_expression)),
					optional('?'),
					'[',
					field('index', $.expression),
					']',
				),
			),

		arguments: ($) =>
			seq('(', commaSep(choice($.expression, $.spread_element)), optional(','), ')'),

		function_expression: ($) =>
			seq(
				optional('async'),
				'function',
				optional('*'),
				optional(field('name', $.identifier)),
				optional(field('type_parameters', $.type_parameters)),
				field('parameters', $.formal_parameters),
				optional($._type_annotation),
				field('body', choice($.statement_block, $.jsx_statement_container)),
			),

		arrow_function: ($) =>
			seq(
				optional('async'),
				choice(
					field('parameter', choice($.identifier, $._using_identifier)),
					seq(
						optional(field('type_parameters', $.type_parameters)),
						field('parameters', $.formal_parameters),
					),
				),
				optional($._type_annotation),
				'=>',
				field('body', choice($.expression, $.statement_block, $.jsx_statement_container)),
			),

		class_expression: ($) =>
			seq(
				optional('abstract'),
				'class',
				optional(field('name', $.identifier)),
				optional(field('type_parameters', $.type_parameters)),
				optional($.class_heritage),
				field('body', $.class_body),
			),

		object: ($) =>
			seq(
				'{',
				commaSep(
					choice(
						$.pair,
						$.spread_element,
						$.method_definition,
						$.shorthand_property_identifier,
						$._reserved_identifier,
					),
				),
				optional(','),
				'}',
			),

		pair: ($) =>
			prec(PREC.OBJECT, seq(field('key', $.property_name), ':', field('value', $.expression))),

		spread_element: ($) => seq('...', $.expression),

		property_name: ($) =>
			choice(
				$.identifier,
				$.private_property_identifier,
				$.string,
				$.number,
				$.computed_property_name,
			),

		computed_property_name: ($) => seq('[', $.expression, ']'),

		shorthand_property_identifier: ($) =>
			alias($.identifier, $.shorthand_property_identifier_pattern),

		shorthand_property_identifier_pattern: ($) =>
			alias($.identifier, $.shorthand_property_identifier),

		// An element may be empty: a hole (`[1, , 3]`) or a trailing comma.
		array: ($) => seq('[', commaSep(optional(choice($.expression, $.spread_element))), ']'),

		// `_template_chars` stops at a backslash; the escape (`\``, `\${`, `\n`) is
		// an `escape_sequence`, as in a string.
		template_string: ($) =>
			seq('`', repeat(choice($._template_chars, $.escape_sequence, $.template_substitution)), '`'),

		template_substitution: ($) => seq('${', $.expression, '}'),

		jsx_element: ($) =>
			seq(
				field('open_tag', $.jsx_opening_element),
				repeat(field('children', $._jsx_child)),
				field('close_tag', $.jsx_closing_element),
			),

		jsx_fragment: ($) =>
			seq(
				field('open_tag', $.jsx_opening_fragment),
				repeat(field('children', $._jsx_child)),
				field('close_tag', $.jsx_closing_fragment),
			),

		jsx_opening_element: ($) =>
			seq(
				'<',
				field('name', $.jsx_element_name),
				repeat(field('attribute', $._jsx_attribute)),
				'>',
			),

		jsx_opening_fragment: () => seq('<', '>'),

		jsx_closing_element: ($) => seq('</', field('name', $.jsx_element_name), '>'),

		jsx_closing_fragment: () => seq('</', '>'),

		jsx_self_closing_element: ($) =>
			seq(
				'<',
				field('name', $.jsx_non_namespaced_element_name),
				repeat(field('attribute', $._jsx_attribute)),
				'/>',
			),

		// Dynamic tags (`<{expr}>`) hold a single expression; the node is aliased
		// to jsx_expression so editor queries reuse the existing container shape
		// without introducing a new node type.
		_jsx_dynamic_element_name: ($) => alias($.jsx_dynamic_tag_expression, $.jsx_expression),

		jsx_dynamic_tag_expression: ($) => seq('{', $.expression, '}'),

		jsx_element_name: ($) =>
			choice($.identifier, $.jsx_namespace_name, $.jsx_member_name, $._jsx_dynamic_element_name),

		// Non-namespaced variant (used for self-closing elements)
		jsx_non_namespaced_element_name: ($) =>
			choice($.identifier, $.jsx_member_name, $._jsx_dynamic_element_name),

		// Support dotted names in JSX element names (e.g. Namespace.Component)
		// Implemented iteratively to avoid left recursion
		jsx_member_name: ($) => seq($.identifier, repeat1(seq('.', $.identifier))),

		jsx_namespace_name: ($) => seq($.identifier, ':', $.identifier),

		jsx_hyphenated_name: ($) => seq($.identifier, repeat1(seq('-', $.identifier))),

		_jsx_attribute: ($) => choice($.jsx_attribute, $.jsx_expression),

		jsx_attribute: ($) =>
			seq(
				field(
					'name',
					choice(
						$.identifier,
						// `extends` is a keyword after `<T` where a generic arrow's type
						// parameters can start; it stays an attribute name in a tag.
						alias('extends', $.identifier),
						$.jsx_namespace_name,
						$.jsx_hyphenated_name,
					),
				),
				optional(seq('=', field('value', $._jsx_attribute_value))),
			),

		jsx_expression: ($) =>
			seq(
				'{',
				optional(
					choice(
						$.expression,
						$.spread_element,
						seq('...', $.expression),
						repeat1($.component_statement),
					),
				),
				'}',
			),

		_jsx_attribute_value: ($) =>
			choice($.string, $.jsx_expression, $.jsx_element, $.jsx_fragment, $.jsx_self_closing_element),

		_jsx_child: ($) =>
			choice(
				$.jsx_statement_container,
				$.jsx_if_expression,
				$.jsx_for_expression,
				$.jsx_switch_expression,
				$.jsx_try_expression,
				prec(2, $.style_element),
				prec(2, $.script_element),
				$.jsx_text,
				$.jsx_element,
				$.jsx_fragment,
				$.jsx_self_closing_element,
				$.jsx_expression,
			),

		this: ($) => 'this',
		super: ($) => 'super',
		true: ($) => 'true',
		false: ($) => 'false',
		null: ($) => 'null',
		undefined: ($) => 'undefined',
		import: ($) => 'import',

		// A Unicode escape is part of a name, as in TypeScript and
		// tree-sitter-javascript: `const \u0061 = 1;`, and a tag in text that the
		// scanner opens before one (`<\u0049nner />`, see `lt_starts_tag`).
		identifier: ($) => token(seq(IDENTIFIER_START, repeat(IDENTIFIER_PART))),

		// The name after `#` is a name, escapes and all, as in TypeScript and
		// tree-sitter-javascript: `#\u0061b` is `#ab`.
		private_property_identifier: ($) => token(seq('#', IDENTIFIER_START, repeat(IDENTIFIER_PART))),

		_reserved_identifier: ($) => choice('arguments', 'await', 'fragment', 'track', 'untrack'),

		// `using` is a keyword where a `using` declaration can start and an
		// identifier everywhere else, so `using(x)`, `using.dispose()` and
		// `using = x` still parse as before.
		_using_identifier: ($) => alias('using', $.identifier),

		comment: ($) => token(choice(seq('//', /.*/), seq('/*', /[^*]*\*+([^/*][^*]*\*+)*/, '/'))),

		number: ($) => {
			const hex_literal = seq(choice('0x', '0X'), /[\da-fA-F](_?[\da-fA-F])*/);

			const decimal_digits = /\d(_?\d)*/;
			const signed_integer = seq(optional(choice('-', '+')), decimal_digits);
			const exponent_part = seq(choice('e', 'E'), signed_integer);

			const binary_literal = seq(choice('0b', '0B'), /[0-1](_?[0-1])*/);

			const octal_literal = seq(choice('0o', '0O'), /[0-7](_?[0-7])*/);

			const bigint_literal = seq(
				choice(hex_literal, binary_literal, octal_literal, decimal_digits),
				'n',
			);

			const decimal_integer_literal = choice(
				'0',
				seq(optional('0'), /[1-9]/, optional(seq(optional('_'), decimal_digits))),
			);

			const decimal_literal = choice(
				seq(decimal_integer_literal, '.', optional(decimal_digits), optional(exponent_part)),
				seq('.', decimal_digits, optional(exponent_part)),
				seq(decimal_integer_literal, exponent_part),
				decimal_digits,
			);

			return token(
				choice(hex_literal, decimal_literal, binary_literal, octal_literal, bigint_literal),
			);
		},

		string: ($) =>
			choice(
				seq('"', repeat(choice(token.immediate(prec(1, /[^"\\\n]+/)), $.escape_sequence)), '"'),
				seq("'", repeat(choice(token.immediate(prec(1, /[^'\\\n]+/)), $.escape_sequence)), "'"),
			),

		escape_sequence: ($) =>
			token.immediate(
				seq(
					'\\',
					choice(
						/[^xu0-7]/,
						/[0-7]{1,3}/,
						/x[0-9a-fA-F]{2}/,
						/u[0-9a-fA-F]{4}/,
						/u\{[0-9a-fA-F]+\}/,
						/[\r?][\n\u2028\u2029]/,
					),
				),
			),

		regex: ($) =>
			seq(
				'/',
				field('pattern', $.regex_pattern),
				token.immediate('/'),
				optional(field('flags', $.regex_flags)),
			),

		regex_pattern: ($) =>
			token.immediate(
				prec(
					-1,
					repeat1(
						choice(seq('[', repeat(choice(/[^\]\n\\]/, /\\./)), ']'), seq('\\', /./), /[^/\\\[\n]/),
					),
				),
			),

		regex_flags: ($) => token.immediate(/[a-z]+/),

		type_parameters: ($) => seq('<', commaSep1($.type_parameter), optional(','), '>'),

		type_parameter: ($) =>
			seq($.identifier, optional(seq('extends', $.type)), optional(seq('=', $.type))),

		_type_annotation: ($) => seq(':', $.type),

		type: ($) =>
			choice(
				$.identifier,
				$.predefined_type,
				$.type_identifier,
				$.nested_type_identifier,
				$.generic_type,
				$.object_type,
				$.array_type,
				$.lookup_type,
				$.tuple_type,
				$.union_type,
				$.intersection_type,
				$.function_type,
				$.constructor_type,
				$.literal_type,
				$.template_literal_type,
				$.parenthesized_type,
				$.type_query,
				$.index_type_query,
				$.readonly_type,
				$.renders_type,
			),

		predefined_type: ($) =>
			choice('any', 'number', 'boolean', 'string', 'symbol', 'void', 'unknown', 'never', 'object'),

		type_identifier: ($) => alias($.identifier, $.type_identifier),

		nested_type_identifier: ($) =>
			seq(choice($.identifier, $.nested_type_identifier), '.', $.type_identifier),

		generic_type: ($) => seq(choice($.identifier, $.nested_type_identifier), $.type_arguments),

		type_arguments: ($) => seq('<', commaSep1($.type), optional(','), '>'),

		// Members separate with `,`, `;`, or just a newline (via ASI), like interface_body.
		object_type: ($) =>
			seq('{', repeat(seq($._object_type_member, optional(choice($._semicolon, ',')))), '}'),

		_object_type_member: ($) => choice($.property_signature, $.method_signature, $.index_signature),

		property_signature: ($) =>
			seq(optional('readonly'), field('name', $.property_name), optional('?'), $._type_annotation),

		// Type precedence, tightest first, as in TypeScript: the postfix `T[]` and
		// `T[K]`, then `keyof`, `readonly` and `renders`, then `&`, then `|`. So
		// `A | B[]` is `A | (B[])` and `readonly T[]` is `readonly (T[])`.
		array_type: ($) => prec(TYPE_PREC.POSTFIX, seq($.type, '[', ']')),

		lookup_type: ($) => prec(TYPE_PREC.POSTFIX, seq($.type, '[', $.type, ']')),

		// `typeof a.b` queries the whole dotted name.
		type_query: ($) => prec.right(seq('typeof', choice($.identifier, $.nested_type_identifier))),

		index_type_query: ($) => prec.right(TYPE_PREC.OPERATOR, seq('keyof', $.type)),

		readonly_type: ($) => prec.right(TYPE_PREC.OPERATOR, seq('readonly', $.type)),

		renders_type: ($) =>
			prec.right(
				TYPE_PREC.OPERATOR,
				seq(
					field(
						'operator',
						choice(
							alias($._renders, 'renders'),
							alias($._renders_optional, 'renders?'),
							alias($._renders_many, 'renders*'),
						),
					),
					$.type,
				),
			),

		tuple_type: ($) => seq('[', commaSep1($.type), optional(','), ']'),

		// The first `|` may have no type before it, as when each is on its own line.
		union_type: ($) => prec.left(TYPE_PREC.UNION, seq(optional($.type), '|', $.type)),

		intersection_type: ($) => prec.left(TYPE_PREC.INTERSECTION, seq($.type, '&', $.type)),

		function_type: ($) => seq(optional($.type_parameters), $.formal_parameters, '=>', $.type),

		constructor_type: ($) =>
			seq(
				optional('abstract'),
				'new',
				optional($.type_parameters),
				$.formal_parameters,
				'=>',
				$.type,
			),

		// A negative number is a literal type too: `0 | -1`.
		literal_type: ($) => choice(seq('-', $.number), $.number, $.string, $.true, $.false, $.null),

		// `` `id-${number}` ``: a template whose substitutions are types.
		template_literal_type: ($) =>
			seq('`', repeat(choice($._template_chars, $.escape_sequence, $.template_type)), '`'),

		template_type: ($) => seq('${', $.type, '}'),

		parenthesized_type: ($) => seq('(', $.type, ')'),

		initializer: ($) => seq('=', $.expression),

		_semicolon: ($) => choice($._automatic_semicolon, ';'),
	},
});

function commaSep(rule) {
	return optional(commaSep1(rule));
}

function commaSep1(rule) {
	return seq(rule, repeat(seq(',', rule)));
}
