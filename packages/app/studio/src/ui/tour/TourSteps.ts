import {Procedure} from "@opendaw/lib-std"
import {Workspace} from "@/ui/workspace/Workspace"
import {StudioService} from "@/service/StudioService"
import {BrowseScope} from "@/ui/browse/BrowseScope"
import {TourAnchor} from "./TourAnchor"
import {TourPlacement} from "./TourPlacement"
import {PanelType} from "@/ui/workspace/PanelType"

export type TourStep = {
    screen: Workspace.ScreenKeys
    placement: TourPlacement
    frame?: number
    headline: string
    text: string
    prepare?: Procedure<StudioService>
}

const browse = (scope: BrowseScope): Procedure<StudioService> => service => {
    service.layout.browseScope.setValue(scope)
    service.panelLayout.showIfAvailable(PanelType.BrowserPanel)
}

// Keys are the anchors. A key without a registered element shows a centered card.
export const TourSteps: Record<TourAnchor, TourStep> = {
    menu: {
        screen: "default", placement: "below", frame: 8, headline: "The Studio Menu",
        text: "Everything starts here: new project, open, save and export. You also import your songs, presets and soundfonts here, split stems, and back up to the cloud."
    },
    manuals: {
        screen: "default", placement: "below", frame: 6, headline: "Manuals",
        text: "Stuck on anything? The manuals open in a new tab and explain every part of the studio in plain words."
    },
    midi: {
        screen: "default", placement: "below", frame: 6, headline: "MIDI Keyboard",
        text: "Connect a MIDI keyboard or controller to play instruments with real keys. The capture button keeps notes you played even when you were not recording."
    },
    transport: {
        screen: "default", placement: "below", frame: 4, headline: "Play & Record",
        text: "Play, stop, record and loop. Hover any button to see its keyboard shortcut — the space bar plays and stops."
    },
    timecodes: {
        screen: "default", placement: "below", frame: 2, headline: "Where You Are",
        text: "This shows your position in bars and in minutes and seconds. The metronome next to it clicks the beat while you record."
    },
    screens: {
        screen: "default", placement: "below", frame: 4, headline: "Screens",
        text: "Switch between the song view, the mixer and the other screens. You will spend most of your time in the first two."
    },
    presets: {
        screen: "default", placement: "below", frame: 4, headline: "Sounds & Presets",
        text: "Every instrument and ready-made sound lives in this browser. Click a sound to hear it, press Enter to keep it. The + button on a track does the same for effects."
    },
    samples: {
        screen: "default", placement: "right", frame: 4, headline: "Beats & Loops",
        text: "Thousands of free drums, bass lines and loops. Drag one onto the timeline and it becomes a track in your song.",
        prepare: browse(BrowseScope.Samples)
    },
    soundfonts: {
        screen: "default", placement: "right", frame: 4, headline: "Soundfonts",
        text: "Banks of real instruments — pianos, strings, guitars. Add the Soundfont instrument to a track, then pick a sound from here.",
        prepare: browse(BrowseScope.Soundfonts)
    },
    clips: {
        screen: "default", placement: "right", headline: "Clips",
        text: "Fire loops per track without arranging them first. Good for trying ideas quickly before you build the song.",
        prepare: service => {
            service.layout.browseScope.setValue(BrowseScope.Samples)
            service.timeline.clips.visible.setValue(true)
        }
    },
    regions: {
        screen: "default", placement: "left", headline: "The Timeline",
        text: "Your song lives here. Drag clips around, stretch them, loop them, and double-click a clip to edit its notes or audio."
    },
    devices: {
        screen: "default", placement: "center", headline: "Effects & Instruments",
        text: "The selected track's sound chain: its instrument plus effects like EQ, compressor and reverb. Press + to add one, and turn the knobs to taste."
    },
    mixer: {
        screen: "mixer", placement: "right", headline: "The Mixer",
        text: "Volume and left-right position for every track. Vocals usually sit a little louder and right in the middle."
    },
    analysis: {
        screen: "mixer", placement: "center", headline: "Meters",
        text: "These meters show how loud things really are. Keep the master below the red so your export does not distort."
    },
    modulation: {
        screen: "modulation", placement: "center", headline: "Modulation",
        text: "Advanced: automatic knob movements — for example a filter that opens and closes by itself. Safe to ignore until you want movement in a sound."
    },
    piano: {
        screen: "piano", placement: "center", headline: "Piano Mode",
        text: "Watch the notes of the selected track fall onto piano keys and play along. A fun way to learn a melody."
    },
    project: {
        screen: "project", placement: "center", headline: "Project Info",
        text: "Name your song and add a cover picture and notes. Everything is saved inside the project file."
    },
    shadertoy: {
        screen: "shadertoy", placement: "center", headline: "Visuals",
        text: "A visual effect that dances to your music. Fun for videos — not needed for making the song itself."
    },
    tap: {
        screen: "tap", placement: "center", headline: "Find the Tempo",
        text: "Tap along with a recording to find its speed, then set your project to match it."
    }
}
