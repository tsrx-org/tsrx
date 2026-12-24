/**
 * @tsrx/core - Core compiler infrastructure for tsrx-based frameworks
 *
 * Public API surface uses camelCase. Internal modules retain snake_case per
 * the project's code conventions; the exports below alias them at the boundary.
 */

// Parse
export { parse_module as parseModule } from './parse/parse-module.js';
export {
	get_comment_handlers as getCommentHandlers,
	skipWhitespace,
	isWhitespaceTextNode,
	BINDING_TYPES,
	DestructuringErrors,
	acorn,
	tsPlugin,
} from './parse/index.js';
export { parse_style as parseStyle } from './parse/style.js';

// Scope
export { create_scopes as createScopes, ScopeRoot, Scope } from './scope.js';

// Errors
export { error } from './errors.js';
export { DIAGNOSTIC_CODES, TS_ERRORS, TSRX_ERRORS } from './diagnostics.js';

// Constants
export {
	TEMPLATE_FRAGMENT,
	TEMPLATE_USE_IMPORT_NODE,
	IS_CONTROLLED,
	IS_INDEXED,
	ROOT_CONTROLLED,
	TEMPLATE_SVG_NAMESPACE,
	TEMPLATE_MATHML_NAMESPACE,
	HYDRATION_START,
	HYDRATION_END,
	HYDRATION_ERROR,
	BLOCK_OPEN,
	BLOCK_CLOSE,
	EMPTY_COMMENT,
	ELEMENT_NODE,
	TEXT_NODE,
	COMMENT_NODE,
	DOCUMENT_FRAGMENT_NODE,
	DEFAULT_NAMESPACE,
} from './constants.js';

// Identifier utils
export {
	IDENTIFIER_OBFUSCATION_PREFIX,
	SERVER_IDENTIFIER,
	CSS_HASH_IDENTIFIER,
	obfuscate_identifier as obfuscateIdentifier,
	is_identifier_obfuscated as isIdentifierObfuscated,
	deobfuscate_identifier as deobfuscateIdentifier,
} from './identifier-utils.js';

// Comment utils
export {
	is_ts_pragma as isTsPragma,
	is_ts_suppression_directive as isTsSuppressionDirective,
	is_triple_slash_directive as isTripleSlashDirective,
	is_jsdoc_ts_annotation as isJsdocTsAnnotation,
	should_preserve_comment as shouldPreserveComment,
	format_comment as formatComment,
	get_line_comments_after as getLineCommentsAfter,
} from './comment-utils.js';

// Generic utils
export {
	simple_hash as simpleHash,
	strong_hash as strongHash,
	is_void_element as isVoidElement,
	is_reserved as isReserved,
	is_boolean_attribute as isBooleanAttribute,
	is_dom_property as isDomProperty,
} from './utils.js';

// AST utils
export {
	get_component_from_path as getComponentFromPath,
	object,
	unwrap_pattern as unwrapPattern,
	extract_identifiers as extractIdentifiers,
	build_assignment_value as buildAssignmentValue,
	is_class_node as isClassNode,
	is_function_node as isFunctionNode,
	is_function_or_class_node as isFunctionOrClassNode,
	is_function_or_component_node as isFunctionOrComponentNode,
	has_location,
	is_inside_component as isInsideComponent,
	is_organized_import as isOrganizedImport,
	is_submodule_declaration as isSubmoduleDeclaration,
	is_template_directive as isTemplateDirective,
	is_tsrx_render_output_node as isTsrxRenderOutputNode,
	is_code_block_function_body as isCodeBlockFunctionBody,
	is_statement_list_item as isStatementListItem,
	is_statement_position as isStatementPosition,
	is_layout_whitespace as isLayoutWhitespace,
	render_children as renderChildren,
} from './utils/ast.js';

// Shared TSRX semantic analysis
export { analyze_tsrx as analyzeTsrx } from './analyze/index.js';

// Builders (namespace re-export — members mirror AST node kinds)
export * as builders from './utils/builders.js';

// Also export individual builder utilities used directly
export { set_location as setLocation } from './utils/builders.js';

// Event utils
export {
	is_non_delegated as isNonDelegated,
	is_event_attribute as isEventAttribute,
	is_capture_event as isCaptureEvent,
	get_original_event_name as getOriginalEventName,
	normalize_event_name as normalizeEventName,
	event_name_from_capture as eventNameFromCapture,
	get_attribute_event_name as getAttributeEventName,
	is_passive_event as isPassiveEvent,
} from './utils/events.js';

// Patterns
export {
	regex_whitespace as regexWhitespace,
	regex_whitespaces as regexWhitespaces,
	regex_starts_with_newline as regexStartsWithNewline,
	regex_starts_with_whitespace as regexStartsWithWhitespace,
	regex_starts_with_whitespaces as regexStartsWithWhitespaces,
	regex_ends_with_whitespace as regexEndsWithWhitespace,
	regex_ends_with_whitespaces as regexEndsWithWhitespaces,
	regex_not_whitespace as regexNotWhitespace,
	regex_whitespaces_strict as regexWhitespacesStrict,
	regex_only_whitespaces as regexOnlyWhitespaces,
	regex_newline_characters as regexNewlineCharacters,
	regex_not_newline_characters as regexNotNewlineCharacters,
	regex_is_valid_identifier as regexIsValidIdentifier,
	regex_invalid_identifier_chars as regexInvalidIdentifierChars,
	regex_starts_with_vowel as regexStartsWithVowel,
	regex_heading_tags as regexHeadingTags,
	regex_illegal_attribute_character as regexIllegalAttributeCharacter,
} from './utils/patterns.js';

// Sanitize
export { sanitize_template_string as sanitizeTemplateString } from './utils/sanitize_template_string.js';

// CSS Property Name
export { normalize_css_property_name as normalizeCssPropertyName } from './utils/normalize_css_property_name.js';

// Escaping
export { escape, escape_script as escapeScript } from './utils/escaping.js';

// Transform
export {
	PLATFORMS,
	create_platform_definitions as createPlatformDefinitions,
	get_platform_flag as getPlatformFlag,
	has_platform_flag as hasPlatformFlag,
	has_platform_namespace as hasPlatformNamespace,
	merge_platform_definitions as mergePlatformDefinitions,
	replace_platform_flags as replacePlatformFlags,
	specialize_platform as specializePlatform,
	validate_platform as validatePlatform,
	with_platform_types as withPlatformTypes,
} from './transform/platform.js';
export { lower_components as lowerComponents } from './transform/component.js';
export { with_deferred_imports as withDeferredImports } from './transform/imports.js';
export { is_reference as isReference } from './utils/is-reference.js';
export {
	add_jsx_setup_declaration as addJsxSetupDeclaration,
	collect_param_bindings as collectParamBindings,
	collect_statement_bindings as collectStatementBindings,
	create_hook_safe_helper as createHookSafeHelper,
	create_element_ref_target_type as createElementRefTargetType,
	create_element_ref_target_type_for_name as createElementRefTargetTypeForName,
	create_script_body as createScriptBody,
	build_return_expression as buildReturnExpression,
	createJsxTransform,
	DYNAMIC_FACTORY_LOCAL,
	DYNAMIC_IMPORT_LOCAL,
	ERROR_BOUNDARY_INTERNAL_NAME,
	extract_jsx_setup_declarations as extractJsxSetupDeclarations,
	FRAGMENT_INTERNAL_NAME,
	for_of_pattern_reads_index as forOfPatternReadsIndex,
	get_for_of_shadowed_names as getForOfShadowedNames,
	if_statement_to_jsx_child as ifStatementToJsxChild,
	insert_after_directives as insertAfterDirectives,
	is_component_like_element,
	is_svg_tag_name as isSvgTagName,
	is_mathml_tag_name as isMathmlTagName,
	lower_spread_ref_bags as lowerSpreadRefBags,
	MAP_ITERABLE_ASYNC_INTERNAL_NAME,
	MAP_ITERABLE_INTERNAL_NAME,
	MERGE_REFS_INTERNAL_NAME,
	merge_duplicate_refs as mergeDuplicateRefs,
	NORMALIZE_SPREAD_PROPS_FOR_REF_ATTR_INTERNAL_NAME,
	NORMALIZE_SPREAD_PROPS_INTERNAL_NAME,
	return_value_body_to_expression as returnValueBodyToExpression,
	source_mentions_identifier as sourceMentionsIdentifier,
	create_dynamic_alias_name as createDynamicAliasName,
	SPREAD_REF_BAGS_INTERNAL_NAME,
	SUSPENSE_INTERNAL_NAME,
	switch_statement_to_jsx_child as switchStatementToJsxChild,
	TRY_BODY_INTERNAL_NAME,
	validate_at_most_one_ref_attribute as validateAtMostOneRefAttribute,
	wrap_edge_whitespace as wrapEdgeWhitespace,
} from './transform/jsx/index.js';
export {
	in_jsx_child_context as inJsxChildContext,
	is_empty_jsx_fragment as isEmptyJsxFragment,
	tsx_with_ts_locations as tsxWithTsLocations,
	is_template_if_node as isTemplateIfNode,
	is_template_for_of_node as isTemplateForOfNode,
	is_template_switch_node as isTemplateSwitchNode,
	is_template_try_node as isTemplateTryNode,
} from './transform/jsx/helpers.js';
export {
	collect_style_ref_attributes as collectStyleRefAttributes,
	create_style_class_map as createStyleClassMap,
	create_style_class_map_from_stylesheet as createStyleClassMapFromStylesheet,
	build_style_class_map as buildStyleClassMap,
	create_style_ref_setup_statements as createStyleRefSetupStatements,
	get_style_element_stylesheet as getStyleElementStylesheet,
} from './transform/style-ref.js';
export {
	add_extra_source_mappings_from_matching_expression,
	clone_ast_node,
	clone_identifier,
	clone_jsx_name,
	contains_component_jsx,
	create_compile_error,
	create_generated_identifier,
	create_null_literal,
	destructure_for_of_item,
	flatten_switch_consequent,
	get_for_of_iteration_params,
	has_leading_directive,
	identifier_to_jsx_name,
	is_bare_render_expression,
	is_component_jsx_name,
	is_jsx_child,
	keep_directives,
	set_loc,
	summarize_switch_case,
} from './transform/jsx/ast-builders.js';
export {
	render_stylesheets as renderStylesheets,
	render_css_result as renderCssResult,
} from './transform/stylesheet.js';
export {
	prepare_stylesheet_for_render as prepareStylesheetForRender,
	is_style_element as isStyleElement,
	is_composite_jsx_element as isCompositeElement,
	annotate_with_hash as annotateWithHash,
	annotate_component_with_hash as annotateComponentWithHash,
	add_hash_class as addHashClass,
	MERGE_SPREAD_CLASS_INTERNAL_NAME,
	JOIN_SCOPE_CLASS_INTERNAL_NAME,
} from './transform/scoping.js';
export {
	convert_source_map_to_mappings as convertSourceMapToMappings,
	create_volar_mappings_result as createVolarMappingsResult,
	dedupe_mappings as dedupeMappings,
	serialize_mapping_value as serializeMappingValue,
} from './transform/segments.js';
export {
	find_first_top_level_await as findFirstTopLevelAwait,
	find_first_top_level_await_in_tsrx_function_body as findFirstTopLevelAwaitInTsrxFunctionBody,
} from './transform/await.js';
export {
	is_interleaved_body as isInterleavedBody,
	is_capturable_jsx_child as isCapturableJsxChild,
	capture_jsx_child as captureJsxChild,
} from './transform/jsx-interleave.js';
export {
	is_static_literal as isStaticLiteral,
	is_hoist_safe_expression as isHoistSafeExpression,
	is_hoist_safe_jsx_child as isHoistSafeJsxChild,
	is_hoist_safe_jsx_attribute as isHoistSafeJsxAttribute,
	is_hoist_safe_jsx_node as isHoistSafeJsxNode,
} from './transform/jsx-hoist.js';

// Analyze
export { analyze_css as analyzeCss } from './analyze/css-analyze.js';
export {
	prune_css as pruneCss,
	scope_unmatched_animation_rules as scopeUnmatchedAnimationRules,
} from './analyze/prune.js';
export { create_scope_root as createScopeRoot } from './transform/jsx/style-scopes.js';
export {
	TSRX_DO_WHILE_STATEMENT_ERROR,
	TSRX_DYNAMIC_TAG_EXPRESSION_ERROR,
	TSRX_FORGOTTEN_STATEMENT_CONTAINER_ERROR,
	TSRX_FOR_IN_STATEMENT_ERROR,
	TSRX_FOR_STATEMENT_ERROR,
	TSRX_IF_BREAK_ERROR,
	TSRX_IF_CONTINUE_ERROR,
	TSRX_IF_RETURN_ERROR,
	TSRX_JSX_SPREAD_CHILD_ERROR,
	TSRX_LOOP_BREAK_ERROR,
	TSRX_LOOP_CONTINUE_ERROR,
	TSRX_LOOP_RETURN_ERROR,
	TSRX_RETURN_STATEMENT_ERROR,
	TSRX_WHILE_STATEMENT_ERROR,
	get_return_keyword_node as getReturnKeywordNode,
	get_statement_keyword_node as getStatementKeywordNode,
	validate_tsrx_if_break_statement as validateTsrxIfBreakStatement,
	validate_tsrx_if_continue_statement as validateTsrxIfContinueStatement,
	validate_tsrx_if_return_statement as validateTsrxIfReturnStatement,
	validate_tsrx_loop_break_statement as validateTsrxLoopBreakStatement,
	validate_tsrx_loop_continue_statement as validateTsrxLoopContinueStatement,
	validate_tsrx_loop_return_statement as validateTsrxLoopReturnStatement,
	validate_tsrx_return_statement as validateTsrxReturnStatement,
	validate_tsrx_unsupported_loop_statement as validateTsrxUnsupportedLoopStatement,
	validate_forgotten_statement_container as validateForgottenStatementContainer,
	validate_nesting as validateNesting,
	is_template_value_position as isTemplateValuePosition,
	TSRX_STYLE_APPLY_VALUE_ERROR,
	TSRX_STYLE_APPLY_DUPLICATE_ERROR,
	TSRX_STYLE_APPLY_UNSUPPORTED_HOST_ERROR,
	TSRX_STYLE_RESERVED_CLASS_KEY_ERROR,
	TSRX_STYLE_STANDALONE_AT_MODULE_SCOPE_ERROR,
	TSRX_STYLE_STANDALONE_OUTSIDE_TEMPLATE_ERROR,
	TSRX_STYLE_STANDALONE_NEEDS_FRAGMENT_ERROR,
	TSRX_CSS_GLOBAL_NESTED_IN_PSEUDOCLASS_ERROR,
	TSRX_CSS_GLOBAL_MIDDLE_PLACEMENT_ERROR,
	TSRX_CSS_IMPORT_ERROR,
	tsrx_style_apply_target_error as tsrxStyleApplyTargetError,
	tsrx_style_apply_before_declaration_error as tsrxStyleApplyBeforeDeclarationError,
	tsrx_style_unknown_attribute_error as tsrxStyleUnknownAttributeError,
} from './analyze/validation.js';
export {
	analyze_styles as analyzeStyles,
	is_standalone_style_position as isStandaloneStylePosition,
} from './analyze/style-analyze.js';
