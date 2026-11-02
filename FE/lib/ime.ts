import type { KeyboardEvent } from "react"

/**
 * True while an input method is composing a word (Vietnamese, Japanese, Korean…): the key belongs to it, so Enter finishes
 * the word and must not send. Safari reports the Enter that ends a composition as key code 229 with `isComposing` already
 * false, which is why both are read.
 */
export function isImeKey(event: KeyboardEvent): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229
}
