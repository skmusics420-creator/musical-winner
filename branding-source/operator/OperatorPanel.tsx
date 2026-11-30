import css from "./OperatorPanel.sass?inline"
import {createElement} from "@opendaw/lib-jsx"
import {Events, Html} from "@opendaw/lib-dom"
import {isDefined, Option, Terminable, Terminator} from "@opendaw/lib-std"
import {StudioService} from "@/service/StudioService"
import {Surface} from "@/ui/surface/Surface"
import {OPERATOR_EXAMPLES, OPERATOR_HELP, OperatorEngine} from "@/ui/operator/OperatorEngine"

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

const OperatorPanel = ({lifecycle, service}: Construct) => {
    if (conversation.length === 0) {
        conversation.push({
            role: "operator",
            text: `Hi — I'm your studio operator. Tell me what to do in plain words and I'll do it here in the studio, or ask me how something works.\n${OPERATOR_HELP}`
        })
    }
    const messages: HTMLElement = <div className="op-messages"/>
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
    conversation.forEach(message => append(message))
    let busy = false
    const send = async () => {
        const value = input.value.trim()
        if (busy || value.length === 0) {return}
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
        input.focus()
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
                {closeButton}
            </header>
            <div className="op-examples">Try: {OPERATOR_EXAMPLES}</div>
            {messages}
            <div className="op-input-row">
                {input}
                {sendButton}
            </div>
        </div>
    )
    lifecycle.ownAll(
        Events.subscribe(sendButton, "click", () => {send().catch(() => {})}),
        Events.subscribe(closeButton, "click", () => toggleOperatorPanel(service)),
        Events.subscribe(input, "keydown", event => {
            event.stopPropagation()
            if (event.key === "Enter") {
                event.preventDefault()
                send().catch(() => {})
            }
        }),
        Events.subscribe(input, "keyup", event => event.stopPropagation())
    )
    requestAnimationFrame(() => input.focus())
    return element
}
