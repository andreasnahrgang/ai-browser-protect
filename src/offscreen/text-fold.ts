/** One source character may fold to zero or several, so 'sourceIndex' maps back. */
export interface FoldedText {
  folded: string;
  sourceIndex: number[];
}

function foldChar(char: string): string {
  return char
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '');
}

export function foldText(text: string): FoldedText {
  let folded = '';
  const sourceIndex: number[] = [];

  for (let index = 0; index < text.length; ) {
    const codePoint = text.codePointAt(index)!;
    const char = String.fromCodePoint(codePoint);
    const replacement = foldChar(char);

    for (let k = 0; k < replacement.length; k += 1) {
      sourceIndex.push(index);
    }
    folded += replacement;
    index += char.length;
  }

  sourceIndex.push(text.length);
  return { folded, sourceIndex };
}

export function foldPiece(piece: string): string {
  let out = '';
  for (const char of piece) {
    out += foldChar(char);
  }
  return out;
}
