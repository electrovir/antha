import {createUtcFullDate, toUtcIsoString} from 'date-vir';

/**
 * Converts the whole-second epoch timestamps that C APIs use.
 *
 * @category Internal
 */
export function epochSecondsToIsoString(epochSeconds: number) {
    return toUtcIsoString(createUtcFullDate(epochSeconds * 1000));
}
