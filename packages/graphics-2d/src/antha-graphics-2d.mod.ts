import {defineAnthaMod, SkipExecution} from '@antha/engine';
import {assert} from '@augment-vir/assert';
import {getOrSet, type PartialWithUndefined} from '@augment-vir/common';
import {attachOnResize, css, html, onDomCreated, unsafeCSS, type CSSResult} from 'element-vir';
import {Application as PixiApplication, type ApplicationOptions} from 'pixi.js';

export {Application as PixiApplication} from 'pixi.js';

/**
 * Engine State for {@link createAnthaGraphics2dMod}.
 *
 * @category Internal
 */
export type AnthaGraphics2dModState = {
    pixi: Partial<{
        pixiApplication: PixiApplication;
        canvas: HTMLCanvasElement;
        resizeObserver: ResizeObserver;
    }>;
};

/**
 * Options for {@link createAnthaGraphics2dMod}.
 *
 * @category Internal
 */
export type AnthaGraphics2dModOptions = PartialWithUndefined<{
    /** Options for PixiJS init. */
    pixiOptions: Partial<ApplicationOptions>;
    /** If this is provided, the mod will not create its own canvas. */
    canvas: HTMLCanvasElement;
    extraCanvasStyles: CSSResult | string;
    extraCanvasWrapperStyles: CSSResult | string;
}>;

/**
 * Default values for {@link AnthaGraphics2dModOptions}.
 *
 * @category Internal
 */
export const defaultPixiOptions = {
    background: 'black',
    antialias: true,
    powerPreference: 'high-performance',
} satisfies Partial<ApplicationOptions>;

/**
 * A mod that manages a PixiJS application and its canvas.
 *
 * @category Pre-Built Mods
 */
export function createAnthaGraphics2dMod(
    modOptions?: Readonly<AnthaGraphics2dModOptions> | undefined,
) {
    const pixiApplicationOptions = {
        ...defaultPixiOptions,
        canvas: undefined as undefined | HTMLCanvasElement,
        ...modOptions?.pixiOptions,
    };

    return defineAnthaMod<AnthaGraphics2dModState>({
        modName: 'antha-graphics-2d',
        cleanup({state}) {
            state.pixi?.resizeObserver?.disconnect();
            state.pixi?.pixiApplication?.destroy(true);
        },
        async execute({hostElement, state}) {
            const pixiState = getOrSet(state, 'pixi', () => {
                return {};
            });

            /** The canvas template is already rendered, so keep it without re-rendering the UI. */
            if (pixiState.pixiApplication) {
                return SkipExecution;
            }

            const canvas = pixiApplicationOptions.canvas || pixiState.canvas;

            if (canvas) {
                const pixiApplication = new PixiApplication();
                await pixiApplication.init({
                    resizeTo: hostElement,
                    ...pixiApplicationOptions,
                    canvas,
                });
                pixiState.pixiApplication = pixiApplication;
                /** Pixi's `resizeTo` only re-measures on window resize events. */
                pixiState.resizeObserver = attachOnResize(hostElement, () => {
                    pixiApplication.queueResize();
                }).resizeObserver;
            }

            return pixiApplicationOptions.canvas
                ? undefined
                : html`
                      <div
                          style=${css`
                              box-sizing: border-box;
                              z-index: -1;
                              position: absolute;
                              inset: 0;
                              display: flex;
                              justify-content: center;
                              align-items: center;
                              overflow: hidden;
                              container-type: size;
                              ${unsafeCSS(modOptions?.extraCanvasWrapperStyles)}
                          `}
                      >
                          <canvas
                              style=${css`
                                  box-sizing: border-box;

                                  width: 100%;
                                  height: 100%;
                                  ${unsafeCSS(modOptions?.extraCanvasStyles)}
                              `}
                              id="antha-graphics-2d"
                              ${onDomCreated((element) => {
                                  assert.instanceOf(element, HTMLCanvasElement);
                                  if (!pixiState.canvas) {
                                      pixiState.canvas = element;
                                  }
                              })}
                          ></canvas>
                      </div>
                  `;
        },
    });
}
