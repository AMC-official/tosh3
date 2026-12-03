# Block bodies, closed with `end`.
#
# A C-shaped block (`repeat`, `if`, `forever`, ...) wraps a body. In Tosh3 a body
# is a newline, the body script, and the closing `end` on its own line; the
# closing keyword is not part of the body, so `mouth` selects only the middle
# child. Bodies may be empty, which is why `NL end` is an alternative.
#
# `elsemouth` describes the first half of an if/else: it stops at `else` instead
# of `end`, and the second half is an ordinary `mouth`. Chaining this way means
# `else if` lines fall out for free.
#
# This file is the readable statement of the language's block structure; the
# nearley build reads the same rules from `tosh.ne`. The highlighter walks the
# compiled rules and reads `postprocess.selector` to find a block's Scratch
# category, so the `block(...)` factory has to stay.

# The closing keywords are separators, not values. `else` may be followed by
# anything on the same line; `end` takes the rest of its line and is dropped.
end  -> _ "end"        {% ignore %}
else -> _ "else" _     {% ignore %}

# A body: NL <script> NL end   |   NL end
mouth -> %NL script %NL end   {% select(1) %}
       | %NL end              {% literal(null) %}

# A first if-branch: NL <script> NL else   |   NL else
elsemouth -> %NL script %NL else   {% select(1) %}
           | %NL else              {% literal(null) %}

# The C-shaped blocks. Each number after the selector names the child index the
# branch/body sits at, so the second argument is the condition where there is one.
block -> "repeat" __ n _ mouth                         {% block("doRepeat", 2, 4) %}
       | "if" __ b __ "then" _ mouth                   {% block("doIf", 2, 6) %}
       | "if" __ b __ "then" _ elsemouth mouth         {% block("doIfElse", 2, 6, 7) %}
       | "forever" _ mouth                             {% block("doForever", 2) %}
       | "repeat" __ "until" __ b _ mouth              {% block("doUntil", 4, 6) %}
