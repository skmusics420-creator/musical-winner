// SK-Music-Studio cloud accounts.
//
// Plain fetch against the Supabase REST APIs (auth, PostgREST, storage) —
// no SDK dependency. The anon/publishable key below is public by design:
// row-level security on the server decides what each signed-in artist can
// see (only their own projects). The service_role key is never used here.
//
// Local-first rule: the cloud holds a COPY of a project bundle. Nothing in
// the studio requires an account, and signing out changes nothing locally.

const SUPABASE_URL = "https://silryjkjuuzucrljgeyv.supabase.co"
const SUPABASE_ANON_KEY = "sb_publishable_6S0gaPYIEjhlLd3hgMjdJQ_zLxD0Z1x"
const SESSION_STORAGE_KEY = "sk-music-studio-cloud-session"

export type CloudSession = {
    readonly accessToken: string
    readonly refreshToken: string
    readonly expiresAt: number // epoch milliseconds
    readonly userId: string
    readonly email: string
}

export type CloudProject = {
    readonly id: string
    readonly name: string
    readonly path: string
    readonly size: number
    readonly created_at: string
}

type AuthResponse = {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    user?: {id?: string, email?: string, identities?: ReadonlyArray<unknown>}
}

const plainError = async (response: Response, fallback: string): Promise<Error> => {
    let detail = ""
    try {
        const body = await response.json() as Record<string, unknown>
        const raw = body.msg ?? body.message ?? body.error_description ?? body.error
        if (typeof raw === "string") {detail = raw}
    } catch { /* non-JSON error body: keep the fallback */ }
    if (response.status === 429 || detail.includes("over_email_send_rate_limit")) {
        return new Error("Too many confirmation emails were sent recently, so the email service is " +
            "cooling down. Wait a while (up to an hour) and try again. Nothing was created yet.")
    }
    if (detail.includes("Invalid login credentials")) {
        return new Error("That email and password don't match an account. " +
            "If you just created the account, confirm it from the email first, then sign in.")
    }
    if (detail.includes("Email not confirmed")) {
        return new Error("This account isn't confirmed yet. Open the confirmation email we sent " +
            "you, tap the link, then sign in here.")
    }
    if (detail.toLowerCase().includes("password")) {
        return new Error(`The password was not accepted: ${detail}`)
    }
    return new Error(detail !== "" ? detail : `${fallback} (HTTP ${response.status})`)
}

const request = async (path: string, init: RequestInit, session?: CloudSession): Promise<Response> => {
    const headers = new Headers(init.headers)
    headers.set("apikey", SUPABASE_ANON_KEY)
    if (session !== undefined) {headers.set("Authorization", `Bearer ${session.accessToken}`)}
    try {
        return await fetch(`${SUPABASE_URL}${path}`, {...init, headers})
    } catch {
        throw new Error("Could not reach the cloud service. Check your internet connection and try again.")
    }
}

const toSession = (body: AuthResponse): CloudSession => {
    const userId = body.user?.id
    const email = body.user?.email
    if (body.access_token === undefined || body.refresh_token === undefined ||
        userId === undefined || email === undefined) {
        throw new Error("The cloud service answered in an unexpected way. Please try again.")
    }
    return {
        accessToken: body.access_token,
        refreshToken: body.refresh_token,
        expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
        userId,
        email
    }
}

const storeSession = (session: CloudSession): void => {
    try {window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))} catch { /* private mode */ }
}

export const storedSession = (): CloudSession | null => {
    try {
        const raw = window.localStorage.getItem(SESSION_STORAGE_KEY)
        if (raw === null) {return null}
        const parsed = JSON.parse(raw) as Partial<CloudSession>
        if (typeof parsed.accessToken === "string" && typeof parsed.refreshToken === "string" &&
            typeof parsed.userId === "string" && typeof parsed.email === "string") {
            return {
                accessToken: parsed.accessToken,
                refreshToken: parsed.refreshToken,
                expiresAt: typeof parsed.expiresAt === "number" ? parsed.expiresAt : 0,
                userId: parsed.userId,
                email: parsed.email
            }
        }
    } catch { /* corrupted storage: treat as signed out */ }
    return null
}

const clearSession = (): void => {
    try {window.localStorage.removeItem(SESSION_STORAGE_KEY)} catch { /* ignore */ }
}

// If the artist arrives from a confirmation-email link, Supabase redirects
// back with session tokens in the URL hash. Pick them up, store the session
// and clean the address bar. Returns the session when one was adopted.
export const adoptSessionFromUrl = async (): Promise<CloudSession | null> => {
    if (!window.location.hash.includes("access_token=")) {return null}
    const params = new URLSearchParams(window.location.hash.slice(1))
    const accessToken = params.get("access_token")
    const refreshToken = params.get("refresh_token")
    const expiresIn = Number(params.get("expires_in") ?? "3600")
    window.history.replaceState(null, "", window.location.pathname + window.location.search)
    if (accessToken === null || refreshToken === null) {return null}
    const probe: CloudSession = {accessToken, refreshToken, expiresAt: 0, userId: "", email: ""}
    const response = await request("/auth/v1/user", {method: "GET"}, probe)
    if (!response.ok) {return null}
    const user = await response.json() as {id?: string, email?: string}
    if (user.id === undefined || user.email === undefined) {return null}
    const session: CloudSession = {
        accessToken,
        refreshToken,
        expiresAt: Date.now() + (Number.isFinite(expiresIn) ? expiresIn : 3600) * 1000,
        userId: user.id,
        email: user.email
    }
    storeSession(session)
    return session
}

// Returns a session that is valid right now, refreshing it when it is about
// to expire. Throws a plain-language error when signed out or expired.
export const validSession = async (): Promise<CloudSession> => {
    const session = storedSession()
    if (session === null) {throw new Error("You are not signed in. Sign in first, then try again.")}
    if (session.expiresAt > Date.now() + 60_000) {return session}
    const response = await request("/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({refresh_token: session.refreshToken})
    })
    if (!response.ok) {
        clearSession()
        throw new Error("Your sign-in expired. Please sign in again.")
    }
    const refreshed = toSession(await response.json() as AuthResponse)
    storeSession(refreshed)
    return refreshed
}

export type SignUpResult =
    | {readonly kind: "signed-in", readonly session: CloudSession}
    | {readonly kind: "confirm-email"}
    | {readonly kind: "already-registered"}

export const signUp = async (email: string, password: string): Promise<SignUpResult> => {
    const redirect = encodeURIComponent(window.location.origin + window.location.pathname)
    const response = await request(`/auth/v1/signup?redirect_to=${redirect}`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({email, password})
    })
    if (!response.ok) {throw await plainError(response, "Could not create the account")}
    const body = await response.json() as AuthResponse
    if (body.access_token !== undefined) {
        const session = toSession(body)
        storeSession(session)
        return {kind: "signed-in", session}
    }
    // With email confirmation on, Supabase hides whether the address is new:
    // an empty identities list means the account already exists.
    if (body.user !== undefined && (body.user.identities === undefined || body.user.identities.length === 0)) {
        return {kind: "already-registered"}
    }
    return {kind: "confirm-email"}
}

export const signIn = async (email: string, password: string): Promise<CloudSession> => {
    const response = await request("/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({email, password})
    })
    if (!response.ok) {throw await plainError(response, "Could not sign in")}
    const session = toSession(await response.json() as AuthResponse)
    storeSession(session)
    return session
}

export const signOut = async (): Promise<void> => {
    const session = storedSession()
    clearSession()
    if (session === null) {return}
    try {
        await request("/auth/v1/logout", {method: "POST"}, session)
    } catch { /* local sign-out already done; server session expires on its own */ }
}

export const listCloudProjects = async (): Promise<ReadonlyArray<CloudProject>> => {
    const session = await validSession()
    const response = await request(
        "/rest/v1/projects?select=id,name,path,size,created_at&order=created_at.desc",
        {method: "GET"}, session)
    if (!response.ok) {throw await plainError(response, "Could not load your cloud projects")}
    return await response.json() as ReadonlyArray<CloudProject>
}

const safeFileName = (projectName: string): string => {
    const cleaned = projectName.trim().replace(/[^\w\- ]+/g, "").replace(/\s+/g, "-")
    return `${cleaned === "" ? "Untitled" : cleaned}.odb`
}

// Uploads the bundle bytes and records/refreshes the project row. Saving a
// project with the same name replaces its cloud copy.
export const saveProjectToCloud = async (projectName: string, bundle: ArrayBuffer): Promise<CloudProject> => {
    const session = await validSession()
    const path = `${session.userId}/${safeFileName(projectName)}`
    const upload = await request(`/storage/v1/object/projects/${path}`, {
        method: "POST",
        headers: {"Content-Type": "application/octet-stream", "x-upsert": "true"},
        body: bundle
    }, session)
    if (!upload.ok) {throw await plainError(upload, "The upload to the cloud failed")}
    // Refresh the row so the listed date/size always match the stored file.
    const removeOld = await request(`/rest/v1/projects?path=eq.${encodeURIComponent(path)}`, {
        method: "DELETE"
    }, session)
    if (!removeOld.ok) {throw await plainError(removeOld, "Uploaded, but the project list could not be updated")}
    const insert = await request("/rest/v1/projects", {
        method: "POST",
        headers: {"Content-Type": "application/json", "Prefer": "return=representation"},
        body: JSON.stringify({owner: session.userId, name: projectName, path, size: bundle.byteLength})
    }, session)
    if (!insert.ok) {throw await plainError(insert, "Uploaded, but the project list could not be updated")}
    const rows = await insert.json() as ReadonlyArray<CloudProject>
    if (rows.length === 0) {throw new Error("Uploaded, but the project list could not be updated.")}
    return rows[0]
}

export const downloadCloudProject = async (project: CloudProject): Promise<ArrayBuffer> => {
    const session = await validSession()
    const response = await request(`/storage/v1/object/projects/${project.path}`, {method: "GET"}, session)
    if (!response.ok) {throw await plainError(response, "Could not download that project from the cloud")}
    return await response.arrayBuffer()
}

export const deleteCloudProject = async (project: CloudProject): Promise<void> => {
    const session = await validSession()
    const removeFile = await request("/storage/v1/object/projects", {
        method: "DELETE",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({prefixes: [project.path]})
    }, session)
    if (!removeFile.ok) {throw await plainError(removeFile, "Could not delete that project from the cloud")}
    const removeRow = await request(`/rest/v1/projects?id=eq.${encodeURIComponent(project.id)}`, {
        method: "DELETE"
    }, session)
    if (!removeRow.ok) {throw await plainError(removeRow, "File deleted, but the project list could not be updated")}
}
