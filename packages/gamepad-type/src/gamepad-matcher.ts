import {check} from '@augment-vir/assert';
import {
    getObjectTypedValues,
    mapObjectValues,
    type PartialWithUndefined,
    type SelectFrom,
} from '@augment-vir/common';
import {type InputDevice} from 'input-device-handler';
import {defaultGamepadLayouts, standardMappingGamepadLayout} from './default-layouts.js';
import {defaultGamepadBrandMap, defaultGamepadModelMap} from './default-models.js';
import {type GamepadLayout} from './gamepad-layout.js';
import {
    type GamepadBrandMap,
    type GamepadModelMap,
    predefinedGamepadModelDescriptions,
} from './gamepad-model.js';
import {getSystemVersions, type SystemVersions} from './system-versions.js';
import {makeObjectKeysLowercase} from './util/lowercase-keys.js';

/**
 * Options for {@link GamepadMatcher}. Each one defaults to this package's predefined data. A
 * provided map or list replaces the default rather than extending it, so spread the default in
 * (`[...yourEntries, ...defaultGamepadModelMap]`) to keep it.
 *
 * @category Internal
 */
export type GamepadMatcherOptions = PartialWithUndefined<{
    /** The first matching entry wins, so list custom entries before the defaults. */
    modelMap: GamepadModelMap;
    brandMap: Readonly<GamepadBrandMap>;
    layouts: ReadonlyArray<Readonly<GamepadLayout>>;
    /** Defaults to the current system's versions. */
    systemVersions: Readonly<SystemVersions>;
}>;

/**
 * A gamepad to match: its id / name or a device from the input-device-handler package. Only a
 * device carries the browser's `mapping`, which {@link GamepadMatcher.findLayout} needs to fall back
 * to {@link standardMappingGamepadLayout}.
 *
 * @category Internal
 */
export type GamepadToMatch =
    | string
    | Readonly<
          SelectFrom<InputDevice, {deviceName: true}> &
              PartialWithUndefined<SelectFrom<InputDevice, {deviceDetails: true}>>
      >
    | undefined;

/**
 * Matches gamepad names to their model, brand, and layout. Model lookups are cached by gamepad
 * name, so change the model map only through {@link GamepadMatcher.updateModelMap}.
 *
 * @category Main
 */
export class GamepadMatcher {
    protected modelMap: GamepadModelMap;
    protected readonly lowercaseBrandMap: Readonly<Record<PropertyKey, string>>;
    protected readonly layouts: ReadonlyArray<Readonly<GamepadLayout>>;
    protected readonly systemVersions: Readonly<SystemVersions>;
    /** Antha looks up every pressed input's gamepad on every frame. */
    protected readonly modelCache = new Map<string, string | undefined>();

    constructor({
        modelMap = defaultGamepadModelMap,
        brandMap = defaultGamepadBrandMap,
        layouts = defaultGamepadLayouts,
        systemVersions = getSystemVersions(),
    }: Readonly<GamepadMatcherOptions> = {}) {
        this.modelMap = modelMap;
        this.lowercaseBrandMap = makeObjectKeysLowercase(brandMap);
        this.layouts = layouts;
        this.systemVersions = systemVersions;
    }

    /** Replaces the model map and clears the cached model lookups. */
    public updateModelMap(modelMap: GamepadModelMap) {
        this.modelMap = modelMap;
        this.modelCache.clear();
    }

    /** The model map from the constructor or the last {@link GamepadMatcher.updateModelMap} call. */
    public readModelMap() {
        return this.modelMap;
    }

    /**
     * Finds the gamepad's model, brand, and model description. Each is `undefined` when the gamepad
     * is not known.
     */
    public findModel(gamepad: GamepadToMatch) {
        const gamepadModel = this.findGamepadModel(gamepad);

        return {
            gamepadModel,
            gamepadBrand: (gamepadModel && this.lowercaseBrandMap[gamepadModel]) || undefined,
            gamepadModelDescription:
                (gamepadModel && predefinedGamepadModelDescriptions[gamepadModel]) || undefined,
        };
    }

    /**
     * Finds the layout for the gamepad's model that best matches the system versions. When the
     * gamepad's model is not known or has no layout, returns {@link standardMappingGamepadLayout}
     * for a device whose browser reports `mapping: 'standard'`, and `undefined` otherwise.
     */
    public findLayout(gamepad: GamepadToMatch): GamepadLayout | undefined {
        return (
            this.findModelLayout(gamepad) ||
            (!check.isString(gamepad) && gamepad?.deviceDetails?.mapping === 'standard'
                ? standardMappingGamepadLayout
                : undefined)
        );
    }

    /** Finds the layout for the gamepad's model that best matches the system versions. */
    protected findModelLayout(gamepad: GamepadToMatch): GamepadLayout | undefined {
        const gamepadModel = this.findGamepadModel(gamepad);

        if (!gamepadModel) {
            return undefined;
        }

        const byGamepadModel = this.layouts.filter((layout) => {
            return layout.gamepadModels.includes(gamepadModel);
        });

        if (byGamepadModel.length <= 1) {
            return byGamepadModel[0];
        }

        return byGamepadModel.reduce<{
            layout: GamepadLayout | undefined;
            score: number;
        }>(
            (highestScoring, layout) => {
                const score = scoreLayoutSystemVersions(this.systemVersions, layout);

                return score > highestScoring.score
                    ? {
                          score,
                          layout,
                      }
                    : highestScoring;
            },
            {
                layout: undefined,
                score: -1,
            },
        ).layout;
    }

    /** Finds the gamepad's model through the model cache. */
    protected findGamepadModel(gamepad: GamepadToMatch) {
        const gamepadName = (check.isString(gamepad) ? gamepad : gamepad?.deviceName) || '';

        if (!gamepadName) {
            return undefined;
        } else if (this.modelCache.has(gamepadName)) {
            return this.modelCache.get(gamepadName);
        }

        const lowercaseName = gamepadName.toLowerCase();
        const gamepadModel =
            this.modelMap.find((entry) => {
                /**
                 * `search` ignores a `g` or `y` flag's saved `lastIndex`, which would make `test`
                 * fail on every other call for the same name.
                 */
                return check.isString(entry.match)
                    ? entry.match.toLowerCase() === lowercaseName
                    : gamepadName.search(entry.match) !== -1;
            })?.gamepadModel || undefined;

        this.modelCache.set(gamepadName, gamepadModel);
        return gamepadModel;
    }
}

/** Gives a score to the layout based on how closely it matches the current system. */
function scoreLayoutSystemVersions(
    systemVersions: Readonly<SystemVersions>,
    layout: Readonly<GamepadLayout>,
) {
    const scores = layout.systemVersions.map((layoutSystemVersions) => {
        const matches = getObjectTypedValues(
            mapObjectValues(systemVersions, (key, value) => {
                return layoutSystemVersions[key].toLowerCase() === value.toLowerCase();
            }),
        );

        return matches.reduce((sum, match) => {
            return sum + (match ? 1 : 0);
        }, 0);
    });

    return Math.max(...scores);
}
