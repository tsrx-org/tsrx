#include <tree_sitter/parser.h>
#include <string.h>
#include <wctype.h>

enum TokenType {
  AUTOMATIC_SEMICOLON,
  TEMPLATE_CHARS,
  TERNARY_QMARK,
  JSX_TEXT,
  SCRIPT_CONTENT,
  STYLE_CONTENT,
  COMPONENT,
  RENDERS,
  RENDERS_OPTIONAL,
  RENDERS_MANY,
  FUNCTION_SIGNATURE_AUTOMATIC_SEMICOLON,
  CONDITION_EXTENDS,
};

void *tree_sitter_tsrx_external_scanner_create() { return NULL; }
void tree_sitter_tsrx_external_scanner_destroy(void *p) {}
void tree_sitter_tsrx_external_scanner_reset(void *p) {}
unsigned tree_sitter_tsrx_external_scanner_serialize(void *p, char *buffer) { return 0; }
void tree_sitter_tsrx_external_scanner_deserialize(void *p, const char *b, unsigned n) {}

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }
static void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

// Reads whitespace and comments. `skip_chars` skips them, for the start of a
// token; a lookahead in the middle of a token passes false, because a skip
// there moves the token's start past what it has read.
static bool read_whitespace_and_comments(TSLexer *lexer, bool skip_chars) {
  for (;;) {
    while (iswspace(lexer->lookahead)) {
      lexer->advance(lexer, skip_chars);
    }

    if (lexer->lookahead == '/') {
      lexer->advance(lexer, skip_chars);

      if (lexer->lookahead == '/') {
        lexer->advance(lexer, skip_chars);
        while (lexer->lookahead != 0 && lexer->lookahead != '\n') {
          lexer->advance(lexer, skip_chars);
        }
      } else if (lexer->lookahead == '*') {
        lexer->advance(lexer, skip_chars);
        while (true) {
          if (lexer->lookahead == 0) return false;
          if (lexer->lookahead == '*') {
            lexer->advance(lexer, skip_chars);
            if (lexer->lookahead == '/') {
              lexer->advance(lexer, skip_chars);
              break;
            }
          } else {
            lexer->advance(lexer, skip_chars);
          }
        }
      } else {
        return false;
      }
    } else {
      return true;
    }
  }
}

static bool scan_whitespace_and_comments(TSLexer *lexer) {
  return read_whitespace_and_comments(lexer, true);
}

static bool advance_whitespace_and_comments(TSLexer *lexer) {
  return read_whitespace_and_comments(lexer, false);
}

static bool scan_automatic_semicolon(TSLexer *lexer) {
  lexer->result_symbol = AUTOMATIC_SEMICOLON;
  lexer->mark_end(lexer);

  for (;;) {
    if (lexer->lookahead == 0) return true;
    if (lexer->lookahead == '}') return true;
    if (lexer->is_at_included_range_start(lexer)) return true;
    if (lexer->lookahead == '\n') break;
    if (!iswspace(lexer->lookahead)) return false;
    skip(lexer);
  }

  skip(lexer);

  if (!scan_whitespace_and_comments(lexer)) return false;

  if (lexer->lookahead == ',') return false;
  if (lexer->lookahead == '.') return false;
  if (lexer->lookahead == ':') return false;
  if (lexer->lookahead == ';') return false;
  if (lexer->lookahead == '*') return false;
  if (lexer->lookahead == '%') return false;
  if (lexer->lookahead == '^') return false;
  if (lexer->lookahead == '+') return false;
  if (lexer->lookahead == '-') return false;
  if (lexer->lookahead == '/') return false;
  if (lexer->lookahead == '<') return false;
  if (lexer->lookahead == '=') return false;
  if (lexer->lookahead == '>') return false;
  if (lexer->lookahead == '|') return false;
  if (lexer->lookahead == '&') return false;
  if (lexer->lookahead == '?') return false;
  if (lexer->lookahead == '[') return false;
  if (lexer->lookahead == '(') return false;

  return true;
}

// The end of a function without a body: where a semicolon can be left out, but
// not before a body on the next line (`{` or `@{`).
static bool scan_function_signature_semicolon(TSLexer *lexer) {
  if (!scan_automatic_semicolon(lexer)) return false;
  lexer->result_symbol = FUNCTION_SIGNATURE_AUTOMATIC_SEMICOLON;
  if (lexer->lookahead == '@') advance(lexer);
  return lexer->lookahead != '{';
}

static bool scan_template_chars(TSLexer *lexer) {
  lexer->result_symbol = TEMPLATE_CHARS;
  for (bool has_content = false;; has_content = true) {
    lexer->mark_end(lexer);
    switch (lexer->lookahead) {
      case '`':
        return has_content;
      case '$':
        advance(lexer);
        if (lexer->lookahead == '{') {
          return has_content;
        }
        break;
      case '\\':
        return has_content;
      case 0:
        return false;
      default:
        advance(lexer);
    }
  }
}

static bool scan_ternary_qmark(TSLexer *lexer) {
  for (;;) {
    if (!iswspace(lexer->lookahead)) break;
    skip(lexer);
  }

  if (lexer->lookahead == '?') {
    advance(lexer);

    if (lexer->lookahead != '?') {
      lexer->mark_end(lexer);
      lexer->result_symbol = TERNARY_QMARK;

      // `a?.b` is an optional chain, but `a?.5:b` is a ternary.
      if (lexer->lookahead == '.') {
        advance(lexer);
        return iswdigit(lexer->lookahead);
      }

      // Nothing a ternary could choose comes next, so the `?` marks an optional
      // parameter: `(a?: T) => b`, `(a?, b?) => c`.
      while (iswspace(lexer->lookahead)) {
        advance(lexer);
      }
      return lexer->lookahead != ':' && lexer->lookahead != ')' && lexer->lookahead != ',';
    }
  }

  return false;
}

static bool is_identifier_start(int32_t c) {
  return c == '_' || c == '$' || iswalpha(c);
}

static bool is_identifier_continue(int32_t c) {
  return is_identifier_start(c) || iswdigit(c);
}

static void scan_identifier_word(TSLexer *lexer, char *word, size_t word_size) {
  unsigned length = 0;

  while (is_identifier_continue(lexer->lookahead)) {
    if (length < word_size - 1) {
      word[length++] = (char)lexer->lookahead;
    }
    advance(lexer);
  }

  word[length] = '\0';
}

static bool check_boundary_lookahead(TSLexer *lexer, const char *word) {
  advance_whitespace_and_comments(lexer);
  if (strcmp(word, "case") == 0) {
    return lexer->lookahead == '\'' || lexer->lookahead == '"' ||
           lexer->lookahead == '`' || lexer->lookahead == '(' ||
           iswdigit(lexer->lookahead) || lexer->lookahead == '-' ||
           is_identifier_start(lexer->lookahead);
  }
  if (strcmp(word, "default") == 0) {
    return lexer->lookahead == ':';
  }
  if (strcmp(word, "else") == 0) {
    return lexer->lookahead == '{' || lexer->lookahead == 'i';
  }
  if (strcmp(word, "catch") == 0) {
    return lexer->lookahead == '(' || lexer->lookahead == '{';
  }
  return lexer->lookahead == '{';
}

// The value of a hex digit, or -1.
static int hex_value(int32_t c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

// The code point that the Unicode escape at the lexer's `\` spells, `\uXXXX`,
// or -1 when it isn't a well-formed one. Reads past what it reads, which the
// text then takes when it's -1, so it doesn't read a braced one (`\u{X}`): its
// `{` starts an expression unless the escape spells a name's start
// (`<\u{31}`), and the text stops before it either way. The compiler reports a
// braced one that does (TS17021).
static int32_t scan_unicode_escape(TSLexer *lexer) {
  advance(lexer);
  if (lexer->lookahead != 'u') return -1;
  advance(lexer);
  int32_t code = 0;
  for (unsigned i = 0; i < 4; i++) {
    int value = hex_value(lexer->lookahead);
    if (value == -1) return -1;
    code = code * 16 + value;
    advance(lexer);
  }
  return code;
}

// Whether a `<` in text starts a tag, as the compiler's `can_start_tag_after_lt`
// decides: the character after it is `/`, `>`, `{`, `@`, `$`, `_`, a letter, or
// a Unicode escape for one of those (`<\u0049nner />`), whose name the
// compiler reports. Otherwise the `<` is text (`1 < 2`, `<\u0031`). A letter
// outside ASCII is one as its other name checks read one, with `iswalpha`, which
// in the C locale takes ASCII letters only, and a braced escape is text (see
// `scan_unicode_escape`). Reads past the `<`; the caller has marked the end of
// the text before it.
static bool lt_starts_tag(TSLexer *lexer) {
  advance(lexer);
  int32_t c = lexer->lookahead;
  if (c == '\\') {
    int32_t code = scan_unicode_escape(lexer);
    return code != -1 && is_identifier_start(code);
  }
  return c == '/' || c == '>' || c == '{' || c == '@' || is_identifier_start(c);
}

// Whether an `@` in text starts a code block or directive, which ends the text,
// as the compiler's `#isCodeBlockStart` and `#isJSXControlFlowDirectiveAt`
// decide: `@{`, `@if (`, `@switch (`, `@for (`, `@for await (` or `@try {`, with
// whitespace or comments allowed before the `(` or `{`. When `continuation` is
// set (the text so far is only whitespace, as between a directive's body and
// its next clause), `@else`, `@empty`, `@pending` and `@catch` followed by what
// they take end it too. Any other `@` is text: `@tsrx/react`, `@if</code>`, a
// lone `@`. Reads past the `@`; the caller has marked the end of the text.
static bool at_ends_text(TSLexer *lexer, bool continuation) {
  advance(lexer);
  if (lexer->lookahead == '{') return true;
  if (!is_identifier_start(lexer->lookahead)) return false;

  char word[16];
  scan_identifier_word(lexer, word, sizeof(word));
  advance_whitespace_and_comments(lexer);
  int32_t next = lexer->lookahead;

  if (strcmp(word, "if") == 0 || strcmp(word, "switch") == 0) return next == '(';
  if (strcmp(word, "try") == 0) return next == '{';
  if (strcmp(word, "for") == 0) {
    if (next == '(') return true;
    if (next != 'a') return false;
    scan_identifier_word(lexer, word, sizeof(word));
    if (strcmp(word, "await") != 0) return false;
    advance_whitespace_and_comments(lexer);
    return lexer->lookahead == '(';
  }

  if (!continuation) return false;
  if (strcmp(word, "else") == 0) {
    // A braced or braceless body, or `else if`.
    if (next == '{' || next == '@') return true;
    if (next == '<') {
      advance(lexer);
      return lexer->lookahead != '/';
    }
    if (next != 'i') return false;
    scan_identifier_word(lexer, word, sizeof(word));
    return strcmp(word, "if") == 0;
  }
  if (strcmp(word, "empty") == 0 || strcmp(word, "pending") == 0) return next == '{';
  if (strcmp(word, "catch") == 0) return next == '(' || next == '{';
  return false;
}

static bool scan_jsx_text(TSLexer *lexer) {
  lexer->result_symbol = JSX_TEXT;
  bool has_content = false;
  bool has_non_whitespace_content = false;
  // True while only whitespace has been consumed since the nearest comment
  // boundary: the token start (right after a sibling element, expression
  // container, or code block) or the start of the current line. A `//` seen
  // while this holds starts a line comment; after real text it is literal, so
  // inline text like `https://…` stays text. `/*` is a comment anywhere.
  bool ws_only_since_boundary = true;

  while (iswspace(lexer->lookahead)) {
    skip(lexer);
    has_content = true;
  }

  if (has_content && lexer->lookahead == '@') {
    // Whitespace before a code block or directive is not a text token. Any
    // other `@` starts the text, after the skipped whitespace.
    if (at_ends_text(lexer, true)) {
      return false;
    }
    has_non_whitespace_content = true;
    ws_only_since_boundary = false;
  }

  for (;;) {
    lexer->mark_end(lexer);
    switch (lexer->lookahead) {
      case '{':
      case '}':
      case 0:
        return has_content;
      case '<':
        if (lt_starts_tag(lexer)) {
          return has_content;
        }
        has_content = true;
        has_non_whitespace_content = true;
        ws_only_since_boundary = false;
        break;
      case '@': {
        if (at_ends_text(lexer, !has_non_whitespace_content)) {
          return has_content;
        }
        has_content = true;
        has_non_whitespace_content = true;
        ws_only_since_boundary = false;
        break;
      }
      case '/': {
        advance(lexer);
        if (lexer->lookahead == '*') {
          return has_content;
        }
        if (lexer->lookahead == '/' && ws_only_since_boundary) {
          return has_content;
        }
        has_content = true;
        has_non_whitespace_content = true;
        ws_only_since_boundary = false;
        break;
      }
      default:
        if (is_identifier_start(lexer->lookahead)) {
          if (!has_non_whitespace_content) {
            char word[16];
            scan_identifier_word(lexer, word, sizeof(word));
            if (strcmp(word, "finally") == 0 && check_boundary_lookahead(lexer, word)) {
              return false;
            }
            has_content = true;
            has_non_whitespace_content = true;
            ws_only_since_boundary = false;
            break;
          }
          while (is_identifier_continue(lexer->lookahead)) {
            advance(lexer);
          }
          has_content = true;
          has_non_whitespace_content = true;
          ws_only_since_boundary = false;
          break;
        }

        if (lexer->lookahead == '\n' || lexer->lookahead == '\r') {
          ws_only_since_boundary = true;
        } else if (!iswspace(lexer->lookahead)) {
          has_non_whitespace_content = true;
          ws_only_since_boundary = false;
        }
        advance(lexer);
        has_content = true;
    }
  }
}

static bool is_line_break(int32_t c) {
  return c == '\n' || c == '\r' || c == 0x2028 || c == 0x2029;
}

// Reads whitespace and comments up to the next token on the line. False when a
// line break, in a comment or not, or the end of the file comes first.
static bool advance_inline_whitespace_and_comments(TSLexer *lexer) {
  for (;;) {
    if (lexer->lookahead == 0 || is_line_break(lexer->lookahead)) return false;
    if (lexer->lookahead == '/') {
      advance(lexer);
      if (lexer->lookahead != '*') return false;
      advance(lexer);
      for (bool star = false; !(star && lexer->lookahead == '/'); advance(lexer)) {
        if (lexer->lookahead == 0 || is_line_break(lexer->lookahead)) return false;
        star = lexer->lookahead == '*';
      }
    } else if (!iswspace(lexer->lookahead)) {
      return true;
    }
    advance(lexer);
  }
}

// The words that carry on an expression or a type after a name, as in
// `component as T`: the compiler's `CONTINUING_WORDS`.
static const char *const CONTINUING_WORDS[] = {
  "as", "extends", "in", "instanceof", "is", "of", "satisfies", NULL,
};

// The words that can't name a declaration: the compiler's `RESERVED_WORDS`.
static const char *const RESERVED_WORDS[] = {
  "break", "case", "catch", "class", "const", "continue", "debugger", "default",
  "delete", "do", "else", "enum", "export", "extends", "false", "finally", "for",
  "function", "if", "import", "in", "instanceof", "new", "null", "return", "super",
  "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with",
  NULL,
};

static bool is_one_of(const char *word, const char *const *words) {
  for (; *words != NULL; words++) {
    if (strcmp(word, *words) == 0) return true;
  }
  return false;
}

// `component` where it starts a declaration, and `renders`, `renders?` or
// `renders*` where it starts a render type. Both are names anywhere else
// (`component(x)`, `renders | null`, `(renders?: T) => U`), so this looks past
// them as the compiler's `is_name_after` and `renders_operator_at` do: a name
// follows on the same line or, after `renders`, a `(` or a string. The compiler
// reports a reserved word after `renders`, which is still a render type.
static bool scan_component_word(TSLexer *lexer, const bool *valid_symbols) {
  while (iswspace(lexer->lookahead)) {
    skip(lexer);
  }

  char word[16];
  scan_identifier_word(lexer, word, sizeof(word));
  bool is_renders = strcmp(word, "renders") == 0;
  if (is_renders ? !valid_symbols[RENDERS]
                 : !valid_symbols[COMPONENT] || strcmp(word, "component") != 0) {
    return false;
  }

  lexer->result_symbol = is_renders ? RENDERS : COMPONENT;
  // Right after a condition's `extends`, a `?` is the condition's, as in the
  // compiler: `X extends renders? A : B`. In parentheses it isn't.
  if (is_renders && valid_symbols[CONDITION_EXTENDS] && lexer->lookahead == '?') return false;
  bool has_sign = is_renders && (lexer->lookahead == '?' || lexer->lookahead == '*');
  if (has_sign) {
    lexer->result_symbol = lexer->lookahead == '?' ? RENDERS_OPTIONAL : RENDERS_MANY;
    advance(lexer);
  }
  lexer->mark_end(lexer);

  bool has_gap = has_sign || iswspace(lexer->lookahead) || lexer->lookahead == '/';
  if (!advance_inline_whitespace_and_comments(lexer)) return false;
  if (is_renders && (lexer->lookahead == '(' || lexer->lookahead == '\'' || lexer->lookahead == '"')) {
    return true;
  }
  if (!has_gap || (!is_identifier_start(lexer->lookahead) && lexer->lookahead < 0x80)) return false;

  scan_identifier_word(lexer, word, sizeof(word));
  // With a letter outside ASCII next, `word` is only the start of the name.
  if (lexer->lookahead >= 0x80) return true;
  return !is_one_of(word, CONTINUING_WORDS) && (is_renders || !is_one_of(word, RESERVED_WORDS));
}

static bool is_html_whitespace(int32_t c) {
  return c == ' ' || c == '\t' || c == '\n' || c == '\f' || c == '\r';
}

// Raw `<script>` or `<style>` body: consume everything verbatim (including `<`,
// `{`, quotes and comments) up to, but not including, the closing tag. Mirrors
// how tree-sitter-html scans raw text, so JS/TS and CSS bodies never parse as
// template markup. The body ends where the compiler ends it: `end_tag` (`</style`
// or `</script`), optional whitespace, then `>` (`</style >`, `</script >`).
// Returns false for an empty body (the grammar's `optional` handles that) or an
// unterminated element.
static bool scan_raw_text(TSLexer *lexer, enum TokenType symbol, const char *end_tag) {
  lexer->result_symbol = symbol;
  bool has_content = false;

  for (;;) {
    lexer->mark_end(lexer);
    if (lexer->lookahead == 0) {
      return false;
    }
    if (lexer->lookahead == '<') {
      unsigned matched = 0;
      while (end_tag[matched] != '\0' && lexer->lookahead == end_tag[matched]) {
        advance(lexer);
        matched++;
      }
      if (end_tag[matched] == '\0') {
        while (is_html_whitespace(lexer->lookahead)) {
          advance(lexer);
        }
        if (lexer->lookahead == '>') {
          // Full closing tag seen; mark_end above already excluded it.
          return has_content;
        }
      }
      has_content = true;
    } else {
      advance(lexer);
      has_content = true;
    }
  }
}

bool tree_sitter_tsrx_external_scanner_scan(void *payload, TSLexer *lexer,
                                                const bool *valid_symbols) {
  // Error recovery enables every external token. Template chunks are never
  // valid alongside automatic semicolons in a real parse state. In recovery,
  // scanning them could swallow arbitrary code up to an unrelated `${` or
  // backtick; leave recovery to the internal lexer instead.
  if (valid_symbols[TEMPLATE_CHARS] && valid_symbols[AUTOMATIC_SEMICOLON]) {
    return false;
  }

  if (valid_symbols[SCRIPT_CONTENT]) {
    return scan_raw_text(lexer, SCRIPT_CONTENT, "</script");
  }

  if (valid_symbols[STYLE_CONTENT]) {
    return scan_raw_text(lexer, STYLE_CONTENT, "</style");
  }

  if (valid_symbols[TEMPLATE_CHARS]) {
    return scan_template_chars(lexer);
  }

  if (valid_symbols[FUNCTION_SIGNATURE_AUTOMATIC_SEMICOLON]) {
    return scan_function_signature_semicolon(lexer);
  }

  if (valid_symbols[AUTOMATIC_SEMICOLON]) {
    bool ret = scan_automatic_semicolon(lexer);
    // A `?` here can never be an automatic semicolon; when TERNARY_QMARK is
    // also valid, fall through to it instead of returning early (otherwise
    // ternaries never lex whenever ASI is possible at the same position).
    if (!ret && valid_symbols[TERNARY_QMARK] && lexer->lookahead == '?') {
      return scan_ternary_qmark(lexer);
    }
    // A statement can start here without a semicolon, as after `do {} while (x)`.
    return ret || (valid_symbols[COMPONENT] && scan_component_word(lexer, valid_symbols));
  }

  if (valid_symbols[TERNARY_QMARK]) {
    // A function or a class can be a value too, so after its `}` both a ternary
    // and a `component` declaration can follow.
    while (iswspace(lexer->lookahead)) {
      skip(lexer);
    }
    if (lexer->lookahead == '?' || !valid_symbols[COMPONENT]) {
      return scan_ternary_qmark(lexer);
    }
  }

  if (valid_symbols[COMPONENT] || valid_symbols[RENDERS]) {
    return scan_component_word(lexer, valid_symbols);
  }

  if (valid_symbols[JSX_TEXT]) {
    return scan_jsx_text(lexer);
  }

  return false;
}
