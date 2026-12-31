import css from "./CloudPanel.sass?inline"
import {createElement} from "@opendaw/lib-jsx"
import {Events, Html} from "@opendaw/lib-dom"
import {Option, Terminable, Terminator} from "@opendaw/lib-std"
import {ProjectBundle, StudioPreferences} from "@opendaw/studio-core"
import {StudioService} from "@/service/StudioService"
import {Surface} from "@/ui/surface/Surface"
import {
    CloudProject,
    deleteCloudProject,
    downloadCloudProject,
    listCloudProjects,
    saveProjectToCloud,
    signIn,
    signOut,
    signUp,
    storedSession
} from "@/service/CloudAccount"

// Cloud Account panel: sign up / sign in, save the open project to the
// cloud, open or delete cloud projects. The cloud holds a copy — the
// project in this browser stays exactly as it was, signed in or not.

const className = Html.adoptStyleSheet(css, "CloudPanel")

let openTerminator: Option<Terminator> = Option.None

export const toggleCloudPanel = (service: StudioService): void => {
    if (openTerminator.nonEmpty()) {
        openTerminator.unwrap().terminate()
        openTerminator = Option.None
        return
    }
    const terminator = new Terminator()
    const element = CloudPanel({lifecycle: terminator, service, close: () => toggleCloudPanel(service)})
    Surface.get(window).floating.appendChild(element)
    terminator.own(Terminable.create(() => element.remove()))
    openTerminator = Option.wrap(terminator)
}

type Construct = {
    lifecycle: Terminator
    service: StudioService
    close: () => void
}

const formatSize = (bytes: number): string => {
    if (bytes < 1024) {return `${bytes} B`}
    if (bytes < 1024 * 1024) {return `${(bytes / 1024).toFixed(1)} KB`}
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const formatDate = (iso: string): string => {
    const date = new Date(iso)
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleString()
}

const CloudPanel = ({lifecycle, service, close}: Construct) => {
    const body: HTMLElement = <div className="cl-body"/>
    const status: HTMLElement = <div className="cl-status" data-cloud-status/>
    let busy = false

    const setStatus = (text: string, isError: boolean = false): void => {
        status.textContent = text
        status.classList.toggle("error", isError)
        status.style.display = text === "" ? "none" : "block"
    }
    const fail = (error: unknown): void => {
        console.warn(error)
        setStatus(error instanceof Error ? error.message : "Something went wrong. Please try again.", true)
    }
    const run = async (action: () => Promise<void>): Promise<void> => {
        if (busy) {return}
        busy = true
        body.classList.add("busy")
        try {
            await action()
        } catch (error) {
            fail(error)
        } finally {
            busy = false
            body.classList.remove("busy")
        }
    }

    const button = (label: string, action: () => Promise<void>, primary: boolean = false): HTMLButtonElement => {
        const element = document.createElement("button")
        element.type = "button"
        element.className = primary ? "cl-btn primary" : "cl-btn"
        element.textContent = label
        lifecycle.own(Events.subscribe(element, "click", () => {
            element.blur()
            run(action).catch(() => {})
        }))
        return element
    }

    const renderSignedOut = (): void => {
        body.replaceChildren()
        const intro = document.createElement("p")
        intro.className = "cl-intro"
        intro.textContent = "Save your projects to your own cloud account and open them on any " +
            "computer. The cloud keeps a copy — your project in this browser stays untouched."
        const email = document.createElement("input")
        email.type = "email"
        email.placeholder = "Email"
        email.autocomplete = "email"
        email.className = "cl-input"
        const password = document.createElement("input")
        password.type = "password"
        password.placeholder = "Password"
        password.autocomplete = "current-password"
        password.className = "cl-input"
        const credentials = (): {email: string, password: string} => {
            const value = {email: email.value.trim(), password: password.value}
            if (value.email === "" || !value.email.includes("@")) {
                throw new Error("Type your email address first.")
            }
            if (value.password.length < 6) {
                throw new Error("The password needs at least 6 characters.")
            }
            return value
        }
        const doSignIn = async (): Promise<void> => {
            const value = credentials()
            setStatus("Signing in…")
            const session = await signIn(value.email, value.password)
            setStatus(`Signed in as ${session.email}.`)
            renderSignedIn()
        }
        const doSignUp = async (): Promise<void> => {
            const value = credentials()
            setStatus("Creating your account…")
            const result = await signUp(value.email, value.password)
            if (result.kind === "signed-in") {
                setStatus(`Account created — signed in as ${result.session.email}.`)
                renderSignedIn()
            } else if (result.kind === "already-registered") {
                setStatus("That email already has an account. Sign in with it instead — " +
                    "or check your inbox for the confirmation email if you never confirmed it.", true)
            } else {
                setStatus("Account created. Check your email and tap the confirmation link, " +
                    "then come back here and sign in.")
            }
        }
        const row = document.createElement("div")
        row.className = "cl-row"
        row.append(button("Sign in", doSignIn, true), button("Create account", doSignUp))
        body.append(intro, email, password, row)
        email.focus()
    }

    const renderSignedIn = (): void => {
        const session = storedSession()
        if (session === null) {
            renderSignedOut()
            return
        }
        body.replaceChildren()
        const who = document.createElement("p")
        who.className = "cl-intro"
        who.textContent = `Signed in as ${session.email}.`
        const list = document.createElement("div")
        list.className = "cl-list"
        list.setAttribute("data-cloud-list", "")

        const refreshList = async (): Promise<void> => {
            const projects = await listCloudProjects()
            list.replaceChildren()
            if (projects.length === 0) {
                const empty = document.createElement("p")
                empty.className = "cl-empty"
                empty.textContent = "No projects in the cloud yet. Open a project and press " +
                    "“Save current project to Cloud”."
                list.append(empty)
                return
            }
            projects.forEach(project => list.append(projectRow(project, refreshList)))
        }

        const saveCurrent = async (): Promise<void> => {
            const profile = service.projectProfileService.getValue().unwrapOrUndefined()
            if (profile === undefined) {
                throw new Error("No project is open yet. Open or start a project first, then save it to the cloud.")
            }
            const name = profile.meta.name
            setStatus(`Packing “${name}”…`)
            const bundle = await ProjectBundle.encode(profile,
                progress => setStatus(`Packing “${name}”… ${Math.round(progress * 100)}%`))
            setStatus(`Uploading “${name}” (${formatSize(bundle.byteLength)})…`)
            const saved = await saveProjectToCloud(name, bundle)
            setStatus(`Saved “${saved.name}” to the cloud (${formatSize(saved.size)}). ` +
                "Your project here in the browser is unchanged.")
            await refreshList()
        }

        const projectRow = (project: CloudProject, refresh: () => Promise<void>): HTMLElement => {
            const row = document.createElement("div")
            row.className = "cl-project"
            const info = document.createElement("div")
            info.className = "cl-project-info"
            const title = document.createElement("div")
            title.className = "cl-project-name"
            title.textContent = project.name
            const meta = document.createElement("div")
            meta.className = "cl-project-meta"
            meta.textContent = `${formatDate(project.created_at)} · ${formatSize(project.size)}`
            info.append(title, meta)
            const open = button("Open", async () => {
                if (!await service.projectProfileService.approveLosingChanges()) {
                    setStatus("Cancelled — your current project stays open, nothing was changed.")
                    return
                }
                setStatus(`Downloading “${project.name}”…`)
                const buffer = await downloadCloudProject(project)
                // No exclude-uuid: re-opening the cloud copy of the project
                // that is already open is a legitimate "revert to cloud".
                const profile = await ProjectBundle.decode(service, buffer, undefined)
                // Opening a project must not pop the welcome-tour dialog over the panel.
                const visibility = StudioPreferences.settings.visibility
                const before = visibility["offer-studio-tour"]
                visibility["offer-studio-tour"] = false
                try {
                    service.projectProfileService.setValue(Option.wrap(profile))
                } finally {
                    visibility["offer-studio-tour"] = before
                }
                setStatus(`Opened “${project.name}” from the cloud.`)
                close()
            }, true)
            let armed = false
            const remove = document.createElement("button")
            remove.type = "button"
            remove.className = "cl-btn danger"
            remove.textContent = "Delete"
            lifecycle.own(Events.subscribe(remove, "click", () => {
                remove.blur()
                if (!armed) {
                    armed = true
                    remove.textContent = "Sure? Delete"
                    setStatus(`Press “Sure? Delete” to remove “${project.name}” from the cloud. ` +
                        "The copy in this browser is not touched.")
                    return
                }
                run(async () => {
                    setStatus(`Deleting “${project.name}” from the cloud…`)
                    await deleteCloudProject(project)
                    setStatus(`Deleted “${project.name}” from the cloud.`)
                    await refresh()
                }).catch(() => {})
            }))
            row.append(info, open, remove)
            return row
        }

        const actions = document.createElement("div")
        actions.className = "cl-row"
        actions.append(
            button("Save current project to Cloud", saveCurrent, true),
            button("Refresh list", async () => {
                setStatus("Loading your cloud projects…")
                await refreshList()
                setStatus("")
            }))
        const note = document.createElement("p")
        note.className = "cl-note"
        note.textContent = "Saving a project with the same name replaces its cloud copy. " +
            "The cloud is a copy, never the only copy — keep saving in the browser too."
        const signOutRow = document.createElement("div")
        signOutRow.className = "cl-row"
        signOutRow.append(button("Sign out", async () => {
            await signOut()
            setStatus("Signed out. Your projects in this browser are untouched.")
            renderSignedOut()
        }))
        body.append(who, actions, list, note, signOutRow)
        // Direct call, not run(): renderSignedIn is often reached from inside
        // a busy run() (sign-in), whose guard would swallow the refresh.
        setStatus("Loading your cloud projects…")
        refreshList()
            .then(() => {
                if (status.textContent === "Loading your cloud projects…") {setStatus("")}
            })
            .catch(fail)
    }

    const closeButton: HTMLElement = <button className="cl-close" type="button" title="Close">✕</button>
    lifecycle.own(Events.subscribe(closeButton, "click", () => close()))

    if (storedSession() !== null) {
        renderSignedIn()
    } else {
        renderSignedOut()
    }
    setStatus("")

    const panel: HTMLElement = (
        <div className={className} data-cloud-panel>
            <header>
                <h3>Cloud Account</h3>
                {closeButton}
            </header>
            {body}
            {status}
        </div>
    )
    // Typing in the panel must never trigger studio shortcuts (space = play…).
    lifecycle.own(Events.subscribe(panel, "keydown", event => {
        event.stopPropagation()
        if (event.code === "Escape") {close()}
    }))
    lifecycle.own(Events.subscribe(panel, "keyup", event => event.stopPropagation()))
    return panel
}
