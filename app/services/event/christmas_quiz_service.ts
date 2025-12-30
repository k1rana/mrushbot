import { type BrowserContext, type Page } from 'playwright'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import logger from '@adonisjs/core/services/logger'
import { userLogger } from '#services/utils/user_logger'
import { type EventInterface } from '#types/interfaces/event_interface'
import BaseEventService from '#concerns/base_event_service'

/**
 * Answer entry structure for quiz answer bank
 */
interface QuizAnswer {
  keywords: string[]
  answer: number
  answerText: string
}

/**
 * Answer bank structure
 */
interface AnswerBank {
  fallbackAnswer: number
  answers: QuizAnswer[]
}

/**
 * Christmas Quiz Event Service
 *
 * Automates the Christmas Quiz event:
 * - Starts the quiz
 * - Answers 10 questions using answer bank with keyword scoring
 * - Falls back to default answer if no match found
 * - Collects the reward at the end
 */
export default class ChristmasQuizService extends BaseEventService implements EventInterface {
  override readonly eventPath = 'viktorina'

  /**
   * Cached promise for answer bank - prevents double loading with concurrency
   */
  private static answerBankPromise: Promise<AnswerBank> | null = null

  /**
   * Default fallback answer bank (used if JSON fails to load)
   */
  private static readonly DEFAULT_FALLBACK: AnswerBank = {
    fallbackAnswer: 2,
    answers: [],
  }

  /**
   * Get answer bank with lazy loading and promise caching
   * Safe for concurrent calls - first caller loads, others await same promise
   */
  private async getAnswerBank(): Promise<AnswerBank> {
    if (!ChristmasQuizService.answerBankPromise) {
      ChristmasQuizService.answerBankPromise = this.loadAnswerBank()
    }
    return ChristmasQuizService.answerBankPromise
  }

  /**
   * Load answer bank from JSON file
   */
  private async loadAnswerBank(): Promise<AnswerBank> {
    try {
      const currentFilename = fileURLToPath(import.meta.url)
      const currentDirname = dirname(currentFilename)
      const jsonPath = join(currentDirname, '../../../resources/data/quiz_answers.json')

      const content = await readFile(jsonPath, 'utf-8')
      const data = JSON.parse(content) as AnswerBank
      logger.info(`[ChristmasQuiz] Loaded ${data.answers.length} answers from JSON`)
      return data
    } catch (error) {
      logger.error(`[ChristmasQuiz] Failed to load answer bank: ${error}`)
      return ChristmasQuizService.DEFAULT_FALLBACK
    }
  }

  /**
   * Main automation flow for Christmas Quiz.
   */
  async run(browserContext: BrowserContext): Promise<void> {
    const page = await browserContext.newPage()

    try {
      // Check if event is available
      if (!(await this.isAvailable(page))) {
        userLogger.warn(page, '[ChristmasQuiz] Event not available, skipping')
        return
      }

      // Start the quiz
      const started = await this.startQuiz(page)
      if (!started) {
        userLogger.info(page, '[ChristmasQuiz] Could not start quiz (already done?)')
        return
      }

      // Answer all 10 questions
      await this.answerQuestions(page)

      // Collect reward
      await this.collectReward(page)

      userLogger.info(page, '[ChristmasQuiz] Automation completed')
    } catch (error) {
      userLogger.error(page, `[ChristmasQuiz] Error: ${error}`)
    } finally {
      await page.close()
    }
  }

  /**
   * Start the quiz by clicking the Start button
   */
  private async startQuiz(page: Page): Promise<boolean> {
    await page.goto(this.getEventUrl())
    await page.waitForLoadState('domcontentloaded')

    // Look for Start button
    const startButton = page.locator('a.ubtn.green:has-text("Start")').first()
    if (await startButton.isVisible()) {
      await startButton.click()
      await page.waitForLoadState('domcontentloaded')
      userLogger.info(page, '[ChristmasQuiz] Started quiz')
      return true
    }

    return false
  }

  /**
   * Answer all quiz questions (10 questions)
   */
  private async answerQuestions(page: Page): Promise<number> {
    let answeredCount = 0
    const answerBank = await this.getAnswerBank()

    for (let i = 0; i < 10; i++) {
      // Check if we're on a question page
      const questionText = await this.getQuestionText(page)
      if (!questionText) {
        break
      }

      // Find the best answer using keyword scoring
      const answerValue = this.findAnswer(questionText, answerBank)
      userLogger.info(
        page,
        `[ChristmasQuiz] Q${i + 1}: "${questionText.substring(0, 50)}..." → Answer: ${answerValue}`
      )

      // Select the answer and submit
      await this.submitAnswer(page, answerValue)
      answeredCount++
    }

    userLogger.info(page, `[ChristmasQuiz] Answered ${answeredCount} questions`)
    return answeredCount
  }

  /**
   * Get the current question text from the page
   */
  private async getQuestionText(page: Page): Promise<string | null> {
    const questionElement = page.locator('span.lyell').first()
    if (await questionElement.isVisible()) {
      return await questionElement.textContent()
    }
    return null
  }

  /**
   * Find the best answer using keyword scoring
   * Returns the answer value (1-4)
   */
  private findAnswer(questionText: string, answerBank: AnswerBank): number {
    let bestMatch: QuizAnswer | null = null
    let bestScore = 0

    for (const entry of answerBank.answers) {
      let score = 0
      for (const keyword of entry.keywords) {
        if (questionText.toLowerCase().includes(keyword.toLowerCase())) {
          score++
        }
      }

      if (score > bestScore) {
        bestScore = score
        bestMatch = entry
      }
    }

    if (bestMatch && bestScore > 0) {
      logger.info(`[ChristmasQuiz] Matched: "${bestMatch.answerText}" (score: ${bestScore})`)
      return bestMatch.answer
    }

    // Fallback to default answer
    logger.warn(
      `[ChristmasQuiz] No match found, using fallback answer: ${answerBank.fallbackAnswer}`
    )
    return answerBank.fallbackAnswer
  }

  /**
   * Submit an answer by selecting radio button and clicking Reply
   */
  private async submitAnswer(page: Page, answerValue: number): Promise<void> {
    // Click the radio button for the answer
    const radioSelector = `input[name="answer"][value="${answerValue}"]`
    await page.locator(radioSelector).check()

    // Click Reply button
    const replyButton = page.locator('input.ibtn[value="Reply"]').first()
    await replyButton.click()
    await page.waitForLoadState('domcontentloaded')
  }

  /**
   * Collect the reward at the end of the quiz
   */
  private async collectReward(page: Page): Promise<void> {
    // Look for "Excellent" or similar completion button
    const excellentButton = page.locator('a.ubtn.green:has-text("Excellent")').first()
    if (await excellentButton.isVisible()) {
      await excellentButton.click()
      await page.waitForLoadState('domcontentloaded')
      userLogger.info(page, '[ChristmasQuiz] Collected reward')
    }
  }
}
