// Voice for the AI Operator: speech in (browser SpeechRecognition) and speech
// out (SpeechSynthesis). Everything is feature-detected at call time — if the
// browser has no speech recognition, the panel explains that in plain words
// and typing keeps working. No network service of our own is involved; Chrome
// sends speech audio to its own recognition service, as with any website.

type RecognitionResultEventLike = {
    readonly results: ArrayLike<ArrayLike<{readonly transcript: string}>>
}

type RecognitionLike = {
    lang: string
    interimResults: boolean
    maxAlternatives: number
    continuous: boolean
    onresult: ((event: RecognitionResultEventLike) => void) | null
    onerror: ((event: {readonly error: string}) => void) | null
    onend: (() => void) | null
    start: () => void
    stop: () => void
    abort: () => void
}

type RecognitionCtor = new () => RecognitionLike

export const recognitionCtor = (): RecognitionCtor | null => {
    const w = window as unknown as Record<string, unknown>
    const ctor = (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]) as RecognitionCtor | undefined
    return typeof ctor === "function" ? ctor : null
}

export const speechInputSupported = (): boolean => recognitionCtor() !== null

export type ListenOutcome =
    | {readonly kind: "heard", readonly text: string}
    | {readonly kind: "error", readonly error: string}
    | {readonly kind: "silence"}

// One listen: resolves exactly once — with the transcript, an error name, or
// "silence" when recognition ends without a result.
export const listenOnce = (): {readonly promise: Promise<ListenOutcome>, readonly abort: () => void} => {
    const ctor = recognitionCtor()
    if (ctor === null) {
        return {promise: Promise.resolve({kind: "error", error: "unsupported"}), abort: () => {}}
    }
    const recognition = new ctor()
    recognition.lang = "en-US"
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.continuous = false
    let settled = false
    let resolveOutcome: (outcome: ListenOutcome) => void = () => {}
    const promise = new Promise<ListenOutcome>(resolve => {resolveOutcome = resolve})
    // Watchdog: some browsers leave a recognition session hanging with no
    // result, error or end event — never leave the user in a dead listen.
    const watchdog = setTimeout(() => {
        try {recognition.abort()} catch {}
        settle({kind: "silence"})
    }, 12000)
    const settle = (outcome: ListenOutcome) => {
        if (settled) {return}
        settled = true
        clearTimeout(watchdog)
        resolveOutcome(outcome)
    }
    recognition.onresult = event => {
        const last = event.results[event.results.length - 1]
        const transcript = last?.[0]?.transcript?.trim() ?? ""
        settle(transcript.length > 0 ? {kind: "heard", text: transcript} : {kind: "silence"})
    }
    recognition.onerror = event => settle({kind: "error", error: String(event.error ?? "unknown")})
    recognition.onend = () => settle({kind: "silence"})
    try {
        recognition.start()
    } catch {
        settle({kind: "error", error: "start-failed"})
    }
    return {promise, abort: () => {try {recognition.abort()} catch {}}}
}

// Spoken replies are kept short: at most the first couple of sentences, so a
// long written answer (like the help list) doesn't talk forever. The full
// text always stays in the panel.
export const shortenForSpeech = (text: string): string => {
    const flat = text.replace(/[•\n]+/g, " ").replace(/\s+/g, " ").trim()
    if (flat.length <= 240) {return flat}
    const cut = flat.slice(0, 240)
    const sentenceEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "))
    return (sentenceEnd > 80 ? cut.slice(0, sentenceEnd + 1) : cut).trim()
}

export const speechOutputSupported = (): boolean => "speechSynthesis" in window

export const speak = (text: string): Promise<void> => new Promise(resolve => {
    if (!speechOutputSupported()) {resolve(); return}
    const synth = window.speechSynthesis
    try {
        synth.cancel()
        const utterance = new SpeechSynthesisUtterance(shortenForSpeech(text))
        utterance.rate = 1.0
        let done = false
        const finish = () => {if (!done) {done = true; resolve()}}
        utterance.onend = finish
        utterance.onerror = finish
        // Safety net: never hang the call loop on a stuck utterance.
        setTimeout(finish, 20000)
        synth.speak(utterance)
    } catch {resolve()}
})

export const stopSpeaking = (): void => {
    if (speechOutputSupported()) {
        try {window.speechSynthesis.cancel()} catch {}
    }
}
