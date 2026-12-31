import css from "./OperatorPanel.sass?inline"
import {createElement} from "@opendaw/lib-jsx"
import {Events, Html} from "@opendaw/lib-dom"
import {isDefined, Option, Terminable, Terminator} from "@opendaw/lib-std"
import {StudioService} from "@/service/StudioService"
import {Surface} from "@/ui/surface/Surface"
import {OPERATOR_EXAMPLES, OPERATOR_HELP, OperatorEngine} from "@/ui/operator/OperatorEngine"
import {listenOnce, speak, speechInputSupported, stopSpeaking} from "@/ui/operator/OperatorVoice"

const className = Html.adoptStyleSheet(css, "OperatorPanel")

type Message = {readonly role: "user" | "operator", text: string}

// The conversation survives closing and reopening the panel for the session.
const conversation: Array<Message> = []
let openTerminator: Option<Terminator> = Option.None

export const isOperatorPanelOpen = (): boolean => openTerminator.nonEmpty()

export const toggleOperatorPanel = (service: StudioService): void => {
    if (openTerminator.nonEmpty()) {
        openTerminator.unwrap().terminate()
        openTerminator = Option.None
        return
    }
    const terminator = new Terminator()
    const element = OperatorPanel({lifecycle: terminator, service})
    Surface.get(window).floating.appendChild(element)
    terminator.own(Terminable.create(() => element.remove()))
    openTerminator = Option.wrap(terminator)
}

type Construct = {
    lifecycle: Terminator
    service: StudioService
}

const SPEAK_PREF_KEY = "sk-operator-speak"
const UNSUPPORTED_MESSAGE = "This browser can't hear speech — voice typing needs Chrome (on a computer or Android phone). " +
    "Everything still works by typing: type your instruction below and press Send."
const PERMISSION_MESSAGE = "I can't use the microphone — the browser blocked it. Allow the microphone for this site " +
    "(the icon in the address bar), then try again. Typing works as always."

const OperatorPanel = ({lifecycle, service}: Construct) => {
    if (conversation.length === 0) {
        conversation.push({
            role: "operator",
            text: `Hi — I'm your studio operator. Tell me what to do in plain words and I'll do it here in the studio, or ask me how something works. You can also tap Mic and just talk.\n${OPERATOR_HELP}`
        })
    }
    const messages: HTMLElement = <div className="op-messages"/>
    const status: HTMLElement = <div className="op-status"/>
    status.style.display = "none"
    const input: HTMLInputElement = <input className="op-input" type="text"
                                           placeholder="Type an instruction or a question…"
                                           autocomplete="off"/> as HTMLInputElement
    const append = (message: Message): HTMLElement => {
        const bubble: HTMLElement = (
            <div className={`op-bubble ${message.role}`}>
                <div className="op-text">{message.text}</div>
            </div>
        )
        messages.appendChild(bubble)
        messages.scrollTop = messages.scrollHeight
        return bubble
    }
    const appendOperator = (text: string): void => {
        const message: Message = {role: "operator", text}
        conversation.push(message)
        append(message)
    }
    conversation.forEach(message => append(message))

    // --- Spoken replies preference (remembered in this browser) --------------
    let speakPref: string | null = null
    try {speakPref = window.localStorage.getItem(SPEAK_PREF_KEY)} catch {}
    let speakOn = speakPref === "on"
    const speakToggle: HTMLElement = (
        <button className="op-speak" type="button" title="Read the operator's replies aloud">
            {speakOn ? "Voice replies: On" : "Voice replies: Off"}
        </button>
    )
    const setSpeakOn = (on: boolean): void => {
        speakOn = on
        speakPref = on ? "on" : "off"
        try {window.localStorage.setItem(SPEAK_PREF_KEY, speakPref)} catch {}
        speakToggle.textContent = on ? "Voice replies: On" : "Voice replies: Off"
        if (!on) {stopSpeaking()}
    }

    // --- Sending (typed or spoken text) ---------------------------------------
    let busy = false
    const submit = async (rawText: string, speakReply: boolean): Promise<string> => {
        const value = rawText.trim()
        if (busy || value.length === 0) {return ""}
        busy = true
        input.value = ""
        const userMessage: Message = {role: "user", text: value}
        conversation.push(userMessage)
        append(userMessage)
        const pending: Message = {role: "operator", text: "Working on it…"}
        const pendingBubble = append(pending)
        const reply = await OperatorEngine.handle(service, value)
        pending.text = reply
        const textElement = pendingBubble.querySelector(".op-text")
        if (isDefined(textElement)) {textElement.textContent = reply}
        conversation.push(pending)
        messages.scrollTop = messages.scrollHeight
        busy = false
        if (speakReply) {speak(reply).catch(() => {})}
        return reply
    }
    const send = () => {submit(input.value, speakOn).catch(() => {})}

    // --- Voice input ------------------------------------------------------------
    const setStatus = (text: string | null): void => {
        status.textContent = text ?? ""
        status.style.display = text === null ? "none" : ""
    }
    let currentListen: {abort: () => void} | null = null
    let callActive = false
    let consecutiveMisses = 0

    const micButton: HTMLElement = (
        <button className="op-voice-btn" type="button" title="Tap, then say your instruction">Mic — tap and talk</button>
    )
    const callButton: HTMLElement = (
        <button className="op-voice-btn" type="button" title="Hands-free: talk, the operator answers out loud, then listens again">Call — hands-free</button>
    )

    const stopCall = (): void => {
        callActive = false
        currentListen?.abort()
        currentListen = null
        stopSpeaking()
        setStatus(null)
        callButton.textContent = "Call — hands-free"
        callButton.classList.remove("active")
    }

    const runCallCycle = async (): Promise<void> => {
        if (!callActive) {return}
        setStatus("Listening… say a command")
        const listen = listenOnce()
        currentListen = listen
        const outcome = await listen.promise
        currentListen = null
        if (!callActive) {return}
        if (outcome.kind === "heard") {
            consecutiveMisses = 0
            setStatus("Doing it…")
            const reply = await submit(outcome.text, false)
            if (!callActive) {return}
            if (reply.length > 0) {
                setStatus("Speaking…")
                // In call mode replies are spoken unless the user turned voice replies off on purpose.
                if (speakPref !== "off") {await speak(reply)}
            }
            if (callActive) {runCallCycle().catch(() => {})}
            return
        }
        if (outcome.kind === "error" && (outcome.error === "not-allowed" || outcome.error === "service-not-allowed")) {
            stopCall()
            appendOperator(PERMISSION_MESSAGE)
            return
        }
        if (outcome.kind === "error" && outcome.error === "unsupported") {
            stopCall()
            appendOperator(UNSUPPORTED_MESSAGE)
            return
        }
        consecutiveMisses++
        if (consecutiveMisses >= 4) {
            stopCall()
            appendOperator("I keep missing what you say, so I've stopped listening. Tap Call to try again — a quieter room helps — or just type.")
            return
        }
        appendOperator("I didn't catch that — say it again, or tap Stop.")
        setStatus("Speaking…")
        if (speakPref !== "off") {await speak("I didn't catch that. Say it again, or tap Stop.")}
        await new Promise(resolve => setTimeout(resolve, 500))
        if (callActive) {runCallCycle().catch(() => {})}
    }

    const startCall = (): void => {
        if (!speechInputSupported()) {
            appendOperator(UNSUPPORTED_MESSAGE)
            return
        }
        callActive = true
        consecutiveMisses = 0
        callButton.textContent = "Stop"
        callButton.classList.add("active")
        appendOperator("Call started — I'm listening. Say a command (like 'set tempo to 120'), and I'll answer out loud. Tap Stop when you're done.")
        runCallCycle().catch(() => {})
    }

    const micOnce = async (): Promise<void> => {
        if (!speechInputSupported()) {
            appendOperator(UNSUPPORTED_MESSAGE)
            return
        }
        if (callActive || currentListen !== null) {return}
        setStatus("Listening… speak now")
        const listen = listenOnce()
        currentListen = listen
        const outcome = await listen.promise
        currentListen = null
        setStatus(null)
        if (outcome.kind === "heard") {
            input.value = outcome.text
            submit(outcome.text, speakOn).catch(() => {})
        } else if (outcome.kind === "error" && (outcome.error === "not-allowed" || outcome.error === "service-not-allowed")) {
            appendOperator(PERMISSION_MESSAGE)
        } else if (outcome.kind === "error" && outcome.error === "unsupported") {
            appendOperator(UNSUPPORTED_MESSAGE)
        } else {
            appendOperator("I didn't catch that. Tap Mic and try again — or just type it below.")
        }
    }

    const sendButton: HTMLElement = (
        <button className="op-send" type="button">Send</button>
    )
    const closeButton: HTMLElement = (
        <button className="op-close" type="button" title="Close the AI Operator">✕</button>
    )
    const element: HTMLElement = (
        <div className={`${className} op-panel`}>
            <header>
                <h3>AI Operator</h3>
                <div className="op-header-actions">
                    {speakToggle}
                    {closeButton}
                </div>
            </header>
            <div className="op-examples">Try: {OPERATOR_EXAMPLES}</div>
            {messages}
            {status}
            <div className="op-voice-row">
                {micButton}
                {callButton}
            </div>
            <div className="op-input-row">
                {input}
                {sendButton}
            </div>
        </div>
    )
    lifecycle.ownAll(
        Terminable.create(() => {
            callActive = false
            currentListen?.abort()
            stopSpeaking()
        }),
        Events.subscribe(sendButton, "click", () => send()),
        Events.subscribe(closeButton, "click", () => toggleOperatorPanel(service)),
        Events.subscribe(speakToggle, "click", () => setSpeakOn(!speakOn)),
        Events.subscribe(micButton, "click", () => {micOnce().catch(() => {})}),
        Events.subscribe(callButton, "click", () => {if (callActive) {stopCall()} else {startCall()}}),
        Events.subscribe(input, "keydown", event => {
            event.stopPropagation()
            if (event.key === "Enter") {
                event.preventDefault()
                send()
            }
        }),
        Events.subscribe(input, "keyup", event => event.stopPropagation())
    )
    requestAnimationFrame(() => input.focus())
    return element
}
