"use client"

import { useEffect, useRef, useState } from "react"
import { motion, type Variants } from "motion/react"

import { cn } from "@/lib/utils"

interface TypewriterProps {
  /** One string, or several to cycle through. */
  text: string | string[]
  /** Milliseconds per character while typing. */
  speed?: number
  /** Pause before the very first character. */
  initialDelay?: number
  /** How long a finished string sits on screen before it's deleted. */
  waitTime?: number
  /** Milliseconds per character while deleting. */
  deleteSpeed?: number
  /** Cycle back to the first string after the last. Off means the last one stays. */
  loop?: boolean
  className?: string
  showCursor?: boolean
  /** Hide the cursor while characters are being added or removed. */
  hideCursorOnType?: boolean
  cursorChar?: string | React.ReactNode
  cursorClassName?: string
  cursorAnimationVariants?: Variants
  /**
   * Fired once the last string has finished typing and its `waitTime` has
   * elapsed — only meaningful with `loop` off, since a looping typewriter is
   * never finished. Used for handing the screen over to whatever comes next.
   */
  onComplete?: () => void
}

const DEFAULT_CURSOR_VARIANTS: Variants = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: { duration: 0.01, repeat: Infinity, repeatDelay: 0.4, repeatType: "reverse" },
  },
}

/**
 * Types a string out one character at a time, optionally cycling through
 * several.
 *
 * The whole machine is one effect that schedules exactly one timeout: it looks
 * at where the text currently is, works out the single next transition, and
 * sleeps for however long that transition should take. Every state write
 * happens inside that timeout rather than in the effect body — which keeps the
 * step timings honest (a delete tick really is `deleteSpeed` apart) and avoids
 * the cascading re-renders a setState-in-effect would cause.
 */
export default function Typewriter({
  text,
  speed = 50,
  initialDelay = 0,
  waitTime = 2000,
  deleteSpeed = 30,
  loop = true,
  className,
  showCursor = true,
  hideCursorOnType = false,
  cursorChar = "|",
  cursorClassName = "ml-1",
  cursorAnimationVariants = DEFAULT_CURSOR_VARIANTS,
  onComplete,
}: TypewriterProps) {
  const texts = Array.isArray(text) ? text : [text]

  const [displayText, setDisplayText] = useState("")
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isDeleting, setIsDeleting] = useState(false)

  // Kept in a ref so a caller passing an inline arrow doesn't restart the
  // timeout on every render of theirs. Written in an effect rather than during
  // render, which is the only point at which a ref is safe to mutate.
  const onCompleteRef = useRef(onComplete)
  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  const currentText = texts[currentIndex] ?? ""
  const isLast = currentIndex === texts.length - 1
  const isTyped = displayText === currentText

  useEffect(() => {
    // Nothing left to do: the final string is fully typed and we aren't looping.
    if (!loop && isLast && isTyped) {
      const timeout = setTimeout(() => onCompleteRef.current?.(), waitTime)
      return () => clearTimeout(timeout)
    }

    let delay: number
    let step: () => void

    if (isDeleting) {
      if (displayText === "") {
        delay = speed
        step = () => {
          setIsDeleting(false)
          setCurrentIndex((index) => (index + 1) % texts.length)
        }
      } else {
        delay = deleteSpeed
        step = () => setDisplayText((shown) => shown.slice(0, -1))
      }
    } else if (displayText.length < currentText.length) {
      const isFirstCharacterOfAll = displayText === "" && currentIndex === 0
      delay = isFirstCharacterOfAll ? initialDelay + speed : speed
      step = () => setDisplayText(currentText.slice(0, displayText.length + 1))
    } else {
      // Fully typed with more to come — hold, then start deleting.
      delay = waitTime
      step = () => setIsDeleting(true)
    }

    const timeout = setTimeout(step, delay)
    return () => clearTimeout(timeout)
  }, [
    displayText,
    isDeleting,
    currentIndex,
    currentText,
    isLast,
    isTyped,
    loop,
    speed,
    deleteSpeed,
    waitTime,
    initialDelay,
    texts.length,
  ])

  const cursorHidden = hideCursorOnType && (isDeleting || !isTyped)

  return (
    <>
      <span className={className}>{displayText}</span>
      {showCursor && (
        <motion.span
          variants={cursorAnimationVariants}
          initial="initial"
          animate="animate"
          className={cn(cursorClassName, cursorHidden && "hidden")}
        >
          {cursorChar}
        </motion.span>
      )}
    </>
  )
}
