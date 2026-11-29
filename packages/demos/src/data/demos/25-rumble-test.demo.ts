import {extractErrorMessage, wait} from '@augment-vir/common';
import {colorCss} from '@electrovir/color';
import {type AnyDuration, convertDuration, createUtcFullDate} from 'date-vir';
import {css, defineElement, html, listen} from 'element-vir';
import {themeDefaultKey} from 'theme-vir';
import {viraThemeDarkOverride} from 'vira';
import {type AnthaDemo} from '../demo.js';

const darkColors = viraThemeDarkOverride.asTheme.colors;

const rumbleDuration = {
    seconds: 5,
} as const satisfies AnyDuration;

const rumbleTests: ReadonlyArray<
    Readonly<{
        motors: string;
        strongMagnitude: number;
        weakMagnitude: number;
    }>
> = [
    {
        motors: 'Both motors',
        strongMagnitude: 1,
        weakMagnitude: 1,
    },
    {
        motors: 'Strong motor',
        strongMagnitude: 1,
        weakMagnitude: 0,
    },
    {
        motors: 'Weak motor',
        strongMagnitude: 0,
        weakMagnitude: 1,
    },
    {
        motors: 'Both motors',
        strongMagnitude: 0.75,
        weakMagnitude: 0.75,
    },
    {
        motors: 'Both motors',
        strongMagnitude: 0.5,
        weakMagnitude: 0.5,
    },
];

const rumbleTestLabels = rumbleTests.map((test) => {
    return `${test.motors} ${Math.max(test.strongMagnitude, test.weakMagnitude) * 100}%`;
});

const pauseDuration = {
    milliseconds: 500,
} as const satisfies AnyDuration;

enum RunPhase {
    Idle = 'idle',
    Rumbling = 'rumbling',
    Pause = 'pause',
}

async function playTest(test: (typeof rumbleTests)[number]) {
    const actuators = navigator
        .getGamepads()
        .flatMap((gamepad) => (gamepad?.vibrationActuator ? [gamepad.vibrationActuator] : []));

    if (!actuators.length) {
        throw new Error('No gamepad with rumble found. Press a button on the controller first.');
    }

    await Promise.all(
        actuators.map(async (actuator) => {
            await actuator.playEffect('dual-rumble', {
                duration: convertDuration(rumbleDuration, {
                    milliseconds: true,
                }).milliseconds,
                strongMagnitude: test.strongMagnitude,
                weakMagnitude: test.weakMagnitude,
            });
        }),
    );
}

const DemoRumbleTest = defineElement()({
    tagName: 'demo-rumble-test',
    styles: css`
        :host {
            display: flex;
            flex-direction: column;
            gap: 16px;
            box-sizing: border-box;
            height: 100%;
            padding: 16px 16px 48px;
            font-family: sans-serif;
            ${colorCss(darkColors[themeDefaultKey])}
        }

        .banner {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 4px;
            flex-grow: 1;
            padding: 16px;
            border-radius: 24px;
            ${colorCss(darkColors['vira-grey-on-self-body'])}
            text-align: center;

            &.rumbling {
                ${colorCss(darkColors['vira-green-on-self-body'])}
            }

            &.pause {
                ${colorCss(darkColors['vira-yellow-on-self-body'])}
            }
        }

        .phase {
            font-size: 64px;
            font-weight: bold;
        }

        .test-name {
            font-size: 40px;
        }

        .countdown {
            font-size: 120px;
            font-weight: bold;
            font-variant-numeric: tabular-nums;
        }

        .bar {
            width: 100%;
            height: 28px;
            border-radius: 14px;
            background-color: ${darkColors[themeDefaultKey].background.value};

            & div {
                height: 100%;
                border-radius: 14px;
                background-color: ${darkColors[themeDefaultKey].foreground.value};
            }
        }

        .message {
            font-size: 40px;
        }

        .rows {
            display: grid;
            grid-template-columns: 1fr 1fr 1fr;
            gap: 12px;
        }

        button {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 8px 16px;
            border: 6px solid transparent;
            border-radius: 16px;
            font-family: inherit;
            font-size: 32px;
            text-align: left;
            ${colorCss(darkColors['vira-grey-on-self-body'])}
            cursor: pointer;

            &:disabled {
                cursor: default;
                opacity: 0.5;
            }

            &.active {
                opacity: 1;
                border-color: ${darkColors['vira-green-foreground-body'].foreground.value};
                ${colorCss(darkColors['vira-green-on-self-body'])}
            }
        }

        .number {
            font-size: 44px;
            font-weight: bold;
        }

        .run-all {
            grid-column: 1 / -1;
            justify-content: center;
            font-size: 44px;
            font-weight: bold;
            ${colorCss(darkColors['vira-blue-on-self-body'])}
        }
    `,
    state() {
        return {
            phase: RunPhase.Idle,
            activeIndex: -1,
            message: 'Press a button on the controller, then tap a test or Run all.',
            phaseEndTime: 0,
            phaseDuration: 1,
            now: 0,
            isRemoved: false,
            timer: undefined satisfies ReturnType<typeof setInterval> | undefined as
                | ReturnType<typeof setInterval>
                | undefined,
        };
    },
    init({state, updateState}) {
        updateState({
            timer: setInterval(() => {
                if (state.phase !== RunPhase.Idle) {
                    updateState({
                        now: Date.now(),
                    });
                }
            }, 50),
        });
    },
    cleanup({state, updateState}) {
        clearInterval(state.timer);
        updateState({
            isRemoved: true,
        });
    },
    render({state, updateState}) {
        function startPhase(phase: RunPhase, activeIndex: number, duration: Readonly<AnyDuration>) {
            const phaseDuration = convertDuration(duration, {
                milliseconds: true,
            }).milliseconds;

            updateState({
                phase,
                activeIndex,
                phaseEndTime: Date.now() + phaseDuration,
                phaseDuration,
                now: Date.now(),
            });
        }

        async function runTests(indexes: ReadonlyArray<number>) {
            updateState({
                message: '',
            });

            try {
                for (const [
                    order,
                    index,
                ] of indexes.entries()) {
                    const test = rumbleTests[index];

                    if (state.isRemoved || !test) {
                        return;
                    }

                    startPhase(RunPhase.Rumbling, index, rumbleDuration);
                    await playTest(test);

                    if (order < indexes.length - 1) {
                        startPhase(RunPhase.Pause, indexes[order + 1] ?? -1, pauseDuration);
                        await wait(pauseDuration);
                    }
                }
                updateState({
                    phase: RunPhase.Idle,
                    activeIndex: -1,
                    message: 'Done. Tap a test to run it again.',
                });
            } catch (error) {
                updateState({
                    phase: RunPhase.Idle,
                    activeIndex: -1,
                    message: extractErrorMessage(error),
                });
            }
        }

        const secondsLeft = Math.max(0, (state.phaseEndTime - state.now) / 1000);
        const progress = Math.min(1, secondsLeft / (state.phaseDuration / 1000));
        const activeTestLabel = rumbleTestLabels[state.activeIndex];
        const isBusy = state.phase !== RunPhase.Idle;
        const phaseText = {
            [RunPhase.Idle]: 'Not running',
            [RunPhase.Rumbling]: `RUMBLING: TEST ${state.activeIndex + 1}`,
            [RunPhase.Pause]: `PAUSE. NEXT: TEST ${state.activeIndex + 1}`,
        } satisfies Record<RunPhase, string>;

        return html`
            <div class="banner ${state.phase}">
                <div class="phase">${phaseText[state.phase]}</div>
                ${activeTestLabel && isBusy
                    ? html`
                          <div class="test-name">
                              ${activeTestLabel}, ${rumbleDuration.seconds}s
                          </div>
                          <div class="countdown">${secondsLeft.toFixed(1)}s</div>
                          <div class="bar">
                              <div
                                  style=${css`
                                      width: ${progress * 100}%;
                                  `}
                              ></div>
                          </div>
                      `
                    : html`
                          <div class="message">${state.message}</div>
                      `}
            </div>
            <div class="rows">
                ${rumbleTestLabels.map((label, index) => {
                    return html`
                        <button
                            class=${index === state.activeIndex && isBusy ? 'active' : ''}
                            ?disabled=${isBusy}
                            ${listen('click', async () => {
                                if (isBusy) {
                                    return;
                                }
                                await runTests([
                                    index,
                                ]);
                            })}
                        >
                            <span class="number">${index + 1}</span>
                            <span>${label}</span>
                        </button>
                    `;
                })}
                <button
                    class="run-all"
                    ?disabled=${isBusy}
                    ${listen('click', async () => {
                        if (isBusy) {
                            return;
                        }
                        await runTests([...rumbleTests.keys()]);
                    })}
                >
                    Run all
                </button>
            </div>
        `;
    },
});

export const rumbleTestDemo: AnthaDemo = {
    demoName: 'Rumble test',
    demoPathId: 'rumble-test',
    demoSortDate: createUtcFullDate('2026-11-26T12:00:00.000Z'),
    element: DemoRumbleTest,
};
