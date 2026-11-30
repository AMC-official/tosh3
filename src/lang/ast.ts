/** Block = [selector, ...args]. A mouth (C-block body) is Block[] | null. */
export type Arg = any
export type Block = [selector: string, ...args: Arg[]]
export type Script = Block[]
