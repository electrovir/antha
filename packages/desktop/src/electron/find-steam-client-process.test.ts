import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';
import {
    findSteamClientProcess,
    isSameProcessRunning,
    parseProcessStat,
} from './find-steam-client-process.js';

function createStat({
    name,
    parentPid,
    pid,
}: Readonly<{
    name: string;
    parentPid: number;
    pid: number;
}>) {
    return `${pid} (${name}) S ${parentPid} 23160 23160 0 -1 4194304 1465 988 0 0 7 16 0 1 20 0 1 0 ${pid}000 90431488 3140 18446744073709551615`;
}

/** The ancestors of a game Steam launched in Gaming Mode, read from a Steam Deck. */
const gameAncestorStats: ReadonlyMap<number, string> = new Map([
    [
        25_736,
        createStat({
            pid: 25_736,
            name: 'reaper',
            parentPid: 25_735,
        }),
    ],
    [
        25_735,
        createStat({
            pid: 25_735,
            name: 'steam-runtime-s',
            parentPid: 23_347,
        }),
    ],
    [
        23_347,
        createStat({
            pid: 23_347,
            name: 'steam',
            parentPid: 23_160,
        }),
    ],
    [
        23_160,
        createStat({
            pid: 23_160,
            name: 'bash',
            parentPid: 1,
        }),
    ],
]);

describe(parseProcessStat.name, () => {
    it('reads a stat file from a Steam Deck', () => {
        assert.deepEquals(
            parseProcessStat(
                '23347 (steam) S 23160 23160 23160 0 -1 4194304 1465 988 0 0 7 16 0 1 20 0 1 0 2609390 90431488 3140 18446744073709551615\n',
            ),
            {
                name: 'steam',
                pid: 23_347,
                parentPid: 23_160,
                startTime: '2609390',
            },
        );
    });
    it('reads a name with spaces and parentheses', () => {
        assert.deepEquals(
            parseProcessStat(
                createStat({
                    pid: 42,
                    name: 'a (b) c',
                    parentPid: 7,
                }),
            ),
            {
                name: 'a (b) c',
                pid: 42,
                parentPid: 7,
                startTime: '42000',
            },
        );
    });
    it('reads a stat without a start time', () => {
        assert.deepEquals(parseProcessStat('42 (steam) S 7'), {
            name: 'steam',
            pid: 42,
            parentPid: 7,
            startTime: '',
        });
    });
});

describe(findSteamClientProcess.name, () => {
    it('finds the Steam client above the reaper', async () => {
        assert.deepEquals(
            await findSteamClientProcess({
                pid: 25_736,
                readStat(pid) {
                    return Promise.resolve(gameAncestorStats.get(pid));
                },
            }),
            {
                name: 'steam',
                pid: 23_347,
                parentPid: 23_160,
                startTime: '23347000',
            },
        );
    });
    it('finds nothing for a game started outside Steam', async () => {
        assert.isUndefined(
            await findSteamClientProcess({
                pid: 23_160,
                readStat(pid) {
                    return Promise.resolve(gameAncestorStats.get(pid));
                },
            }),
        );
    });
    it('stops at a process that is gone', async () => {
        assert.isUndefined(
            await findSteamClientProcess({
                pid: 999,
                readStat(pid) {
                    return Promise.resolve(gameAncestorStats.get(pid));
                },
            }),
        );
    });
});

describe(isSameProcessRunning.name, () => {
    const steamStat = createStat({
        pid: 25_700,
        name: 'steam',
        parentPid: 1,
    });

    it('detects whether the same process is still running', () => {
        assert.deepEquals(
            [
                isSameProcessRunning({
                    process: parseProcessStat(steamStat),
                    currentStat: steamStat,
                }),
                isSameProcessRunning({
                    process: parseProcessStat(steamStat),
                    currentStat: undefined,
                }),
                isSameProcessRunning({
                    process: parseProcessStat(steamStat),
                    currentStat: steamStat.replace(' 25700000 ', ' 99900000 '),
                }),
            ],
            [
                true,
                false,
                false,
            ],
        );
    });
});
