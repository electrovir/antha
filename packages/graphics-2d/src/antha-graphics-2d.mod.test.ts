import {AnthaEngine, AnthaUi} from '@antha/engine';
import {assert, assertWrap, waitUntil} from '@augment-vir/assert';
import {describe, it, testWeb} from '@augment-vir/test';
import {html} from 'element-vir';
import {createAnthaGraphics2dMod, type AnthaGraphics2dModState} from './antha-graphics-2d.mod.js';
import {createMockPixi} from './mock-pixi.js';

describe(createAnthaGraphics2dMod.name, () => {
    it('creates a mod with the correct name', () => {
        const mod = createAnthaGraphics2dMod();

        assert.strictEquals(mod.modName, 'antha-graphics-2d');
    });

    it('initializes pixi state and returns a template', async () => {
        const mod = createAnthaGraphics2dMod();
        const engine = new AnthaEngine<AnthaGraphics2dModState>({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();

        assert.isDefined(engine.state.pixi);
        assert.isDefined(engine.currentTemplateMap.get(mod));
    });

    it('creates a PixiApplication when canvas is already in state', async () => {
        const mod = createAnthaGraphics2dMod();
        const engine = new AnthaEngine<AnthaGraphics2dModState>({
            mods: [
                mod,
            ],
        });

        engine.state.pixi = {
            canvas: document.createElement('canvas'),
        };

        await engine.runSingleTick();

        assert.isDefined(engine.state.pixi.pixiApplication);

        await engine.reset();
    });

    it('skips execution once the pixi application exists', async () => {
        const mod = createAnthaGraphics2dMod();
        const engine = new AnthaEngine<AnthaGraphics2dModState>({
            mods: [
                mod,
            ],
        });
        let updateCount = 0;

        engine.state.pixi = {
            canvas: document.createElement('canvas'),
        };
        await engine.runSingleTick();
        const template = engine.currentTemplateMap.get(mod);
        engine.observable.listen(false, () => {
            updateCount++;
        });
        await engine.runSingleTick();

        assert.isDefined(template);
        assert.strictEquals(engine.currentTemplateMap.get(mod), template);
        assert.strictEquals(updateCount, 0);

        await engine.reset();
    });

    it('destroys pixi application on cleanup', async () => {
        const mod = createAnthaGraphics2dMod();
        const engine = new AnthaEngine<AnthaGraphics2dModState>({
            mods: [
                mod,
            ],
        });
        const mockApp = createMockPixi();

        engine.state.pixi = {
            pixiApplication: mockApp,
        };

        await engine.reset();

        assert.isTrue(mockApp.stage.destroyed);
    });

    it('cleanup is safe when pixi state is empty', async () => {
        const mod = createAnthaGraphics2dMod();
        const engine = new AnthaEngine<AnthaGraphics2dModState>({
            mods: [
                mod,
            ],
        });

        await assert.doesNotThrow(() => engine.reset());
    });

    it('returns undefined when an external canvas is provided via pixiOptions', async () => {
        const externalCanvas = document.createElement('canvas');
        const mod = createAnthaGraphics2dMod({
            pixiOptions: {
                canvas: externalCanvas,
            },
        });
        const engine = new AnthaEngine<AnthaGraphics2dModState>({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();

        assert.isUndefined(engine.currentTemplateMap.get(mod));
        assert.strictEquals(engine.state.pixi?.pixiApplication?.canvas, externalCanvas);

        await engine.reset();
    });

    it('handles missing background option', async () => {
        const mod = createAnthaGraphics2dMod({
            pixiOptions: {
                background: '',
            },
        });
        const engine = new AnthaEngine<AnthaGraphics2dModState>({
            mods: [
                mod,
            ],
        });

        await engine.runSingleTick();

        assert.isDefined(engine.currentTemplateMap.get(mod));
    });

    it('sets canvas via onDomCreated when rendered', async () => {
        const mod = createAnthaGraphics2dMod();
        const engine = new AnthaEngine<AnthaGraphics2dModState>({
            mods: [
                mod,
            ],
        });

        await testWeb.render(html`
            <${AnthaUi.assign({
                engine,
            })}></${AnthaUi}>
        `);
        await engine.runSingleTick();

        await waitUntil.isDefined(() => engine.state.pixi?.canvas);

        assert.instanceOf(engine.state.pixi?.canvas, HTMLCanvasElement);

        testWeb.cleanupRender();
    });

    it('resizes the canvas to the host element', async () => {
        const mod = createAnthaGraphics2dMod();
        const hostElement = document.createElement('div');
        const engine = new AnthaEngine<AnthaGraphics2dModState>({
            hostElement,
            mods: [
                mod,
            ],
        });

        engine.state.pixi = {
            canvas: document.createElement('canvas'),
        };

        await engine.runSingleTick();

        assert.isDefined(engine.state.pixi.pixiApplication);
        assert.strictEquals(engine.state.pixi.pixiApplication.resizeTo, hostElement);
        assert.isDefined(engine.currentTemplateMap.get(mod));

        await engine.reset();
    });

    it('resizes the canvas when only the host element resizes', async () => {
        const hostElement = document.createElement('div');
        hostElement.style.width = '100px';
        hostElement.style.height = '100px';
        document.body.append(hostElement);
        const engine = new AnthaEngine<AnthaGraphics2dModState>({
            hostElement,
            mods: [
                createAnthaGraphics2dMod(),
            ],
        });

        engine.state.pixi = {
            canvas: document.createElement('canvas'),
        };

        await engine.runSingleTick();

        const pixiApplication = assertWrap.isDefined(engine.state.pixi.pixiApplication);
        assert.strictEquals(pixiApplication.screen.width, 100);

        hostElement.style.width = '250px';

        await waitUntil.isTrue(() => pixiApplication.screen.width === 250);

        await engine.reset();
        hostElement.remove();
    });
});
