import {type SelectFrom} from '@augment-vir/common';

/**
 * The fields of a Linux `/proc/<pid>/stat` file that identify a process and its parent.
 *
 * @category Internal
 */
export type ProcessStat = {
    /** The executable's file name, cut to 15 characters by Linux. */
    name: string;
    pid: number;
    parentPid: number;
    /** When the process started, in clock ticks since boot. Tells a reused pid apart. */
    startTime: string;
};

/**
 * Parses the contents of a Linux `/proc/<pid>/stat` file.
 *
 * @category Internal
 */
export function parseProcessStat(stat: string) {
    /** The name is the only field that can contain spaces and parentheses, and it comes first. */
    const nameEnd = stat.lastIndexOf(')');
    const fieldsAfterName = stat
        .slice(nameEnd + 1)
        .trim()
        .split(' ');

    return {
        name: stat.slice(stat.indexOf('(') + 1, nameEnd),
        pid: Number(stat.slice(0, stat.indexOf(' '))),
        parentPid: Number(fieldsAfterName[1]),
        startTime: fieldsAfterName[19] || '',
    };
}

/**
 * Finds the Steam client among a process's ancestors, the way a game Steam launched on Linux finds
 * the Steam that tracks it.
 *
 * @category Internal
 * @returns `undefined` when no ancestor is the Steam client.
 */
export async function findSteamClientProcess({
    pid,
    readStat,
}: Readonly<{
    /** Where to start looking, usually `process.ppid`. */
    pid: number;
    /** Reads `/proc/<pid>/stat`, or resolves to `undefined` when the process is gone. */
    readStat: (pid: number) => Promise<string | undefined>;
}>): /** Annotated because this recurses. */ Promise<ProcessStat | undefined> {
    if (pid <= 1) {
        return undefined;
    }

    const stat = await readStat(pid);

    if (stat == undefined) {
        return undefined;
    }

    const processStat = parseProcessStat(stat);

    return processStat.name === 'steam'
        ? processStat
        : await findSteamClientProcess({
              pid: processStat.parentPid,
              readStat,
          });
}

/**
 * Checks a fresh read of a process's `/proc/<pid>/stat` file against an earlier one. A pid can be
 * reused by a new process after the first one exits, so only a matching start time counts.
 *
 * @category Internal
 */
export function isSameProcessRunning({
    process,
    currentStat,
}: Readonly<{
    process: Readonly<SelectFrom<ProcessStat, {startTime: true}>>;
    /** The current `/proc/<pid>/stat` contents, or `undefined` when the process is gone. */
    currentStat: string | undefined;
}>) {
    return (
        currentStat != undefined && parseProcessStat(currentStat).startTime === process.startTime
    );
}
