import {check} from '@augment-vir/assert';
import {filterObject} from '@augment-vir/common';
import {type GamepadLayout, type GamepadMatcher, defaultGamepadLayouts} from '../../index.js';

/** The models the user picked for their own gamepads, keyed by lowercase gamepad name. */
export type SavedGamepadModels = Readonly<Partial<Record<string, string>>>;

export type ChangedEntries = {
    layouts: ReadonlyArray<Readonly<GamepadLayout>>;
    models: SavedGamepadModels;
};

export function extractNewChanges(
    {layouts, models}: Readonly<ChangedEntries>,
    lastSubmitted: Readonly<ChangedEntries> | undefined,
    /** Must use only the default model map, so a saved pick that equals the default is skipped. */
    gamepadMatcher: Readonly<GamepadMatcher>,
): Readonly<ChangedEntries> {
    const changedLayouts = layouts.filter((layout) => {
        const matchesDefault = defaultGamepadLayouts.some((defaultLayout) => {
            return check.jsonEquals(defaultLayout, layout);
        });
        const matchesSubmitted: boolean = !!lastSubmitted?.layouts.some((submittedLayout) => {
            return check.jsonEquals(submittedLayout, layout);
        });
        return !matchesDefault && !matchesSubmitted;
    });

    const changedModels = filterObject(models, (deviceName, newModel) => {
        const newFromDefault = gamepadMatcher.findModel(deviceName).gamepadModel !== newModel;
        const newFromSubmitted =
            !lastSubmitted ||
            !(deviceName in lastSubmitted.models) ||
            lastSubmitted.models[deviceName] !== newModel;

        return newFromSubmitted && newFromDefault;
    });

    return {
        layouts: changedLayouts,
        models: changedModels,
    };
}
