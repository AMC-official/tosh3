import BitmapEditor from "./BitmapEditor"
import VectorEditor from "./VectorEditor"
import type { Costume } from "../project/model"

interface Props { costume: Costume; onSave(c: Costume): void; onRename(name: string): void }

/** SVG costumes open in the vector editor, PNG costumes in the bitmap editor (like Scratch). */
export default function PaintEditor({ costume, onSave, onRename }: Props) {
  return costume.format === "svg"
    ? <VectorEditor costume={costume} onSave={onSave} onRename={onRename} />
    : <BitmapEditor costume={costume} onSave={onSave} onRename={onRename} />
}
