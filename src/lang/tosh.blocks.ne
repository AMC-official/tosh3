# ---- Replace Tosh2's brace-based mouth/block rules with `end`-terminated ones.
# Everything else (reporters, predicates, menus) is unchanged. Point the @lexer
# line at your Tosh3 lexer.js. Keep the `block(...)` factory: the highlighter
# reads `rule.postprocess.selector` to find the Scratch category.

end  -> _ "end"        {% ignore %}
else -> _ "else" _     {% ignore %}

# NL <script> NL end      |      NL end   (empty body)
mouth -> %NL script %NL end   {% select(1) %}
       | %NL end              {% literal(null) %}

# body of an if-branch, terminated by `else`
elsemouth -> %NL script %NL else   {% select(1) %}
           | %NL else              {% literal(null) %}

block -> "repeat" __ n _ mouth                         {% block("doRepeat", 2, 4) %}
       | "if" __ b __ "then" _ mouth                   {% block("doIf", 2, 6) %}
       | "if" __ b __ "then" _ elsemouth mouth         {% block("doIfElse", 2, 6, 7) %}
       | "forever" _ mouth                             {% block("doForever", 2) %}
       | "repeat" __ "until" __ b _ mouth              {% block("doUntil", 4, 6) %}
