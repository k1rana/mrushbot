/**
 * TimerParserService - Utility service for parsing time/timer strings.
 */
export default class TimerParserService {
  /**
   * Parse timer text to total minutes.
   * Handles flexible formats with any combination of d/h/m/s units.
   * Examples: "2d 10m", "5h 30s", "10m 5s", "1d 2h", "45s"
   *
   * @param timerText - Timer text containing time units (e.g., "Battle will begin in: 2d 10m")
   * @returns Total time in minutes
   */
  parseToMinutes(timerText: string): number {
    const daysMatch = timerText.match(/(\d+)\s*d/)
    const hoursMatch = timerText.match(/(\d+)\s*h/)
    const minutesMatch = timerText.match(/(\d+)\s*m(?!s)/) // avoid matching 'ms'
    const secondsMatch = timerText.match(/(\d+)\s*s/)

    const days = daysMatch ? Number.parseInt(daysMatch[1], 10) : 0
    const hours = hoursMatch ? Number.parseInt(hoursMatch[1], 10) : 0
    const minutes = minutesMatch ? Number.parseInt(minutesMatch[1], 10) : 0
    const seconds = secondsMatch ? Number.parseInt(secondsMatch[1], 10) : 0

    return days * 24 * 60 + hours * 60 + minutes + seconds / 60
  }

  /**
   * Parse timer text to total seconds.
   *
   * @param timerText - Timer text containing time units
   * @returns Total time in seconds
   */
  parseToSeconds(timerText: string): number {
    return this.parseToMinutes(timerText) * 60
  }

  /**
   * Check if timer is within threshold.
   *
   * @param timerText - Timer text containing time units
   * @param thresholdMinutes - Threshold in minutes
   * @returns true if timer is <= threshold
   */
  isWithinThreshold(timerText: string, thresholdMinutes: number): boolean {
    return this.parseToMinutes(timerText) <= thresholdMinutes
  }
}
