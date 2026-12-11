/**
 * The owner's two real survey types (2026-12-11), question text verbatim ("Formanova", "IMPROVE button" as written).
 * Goals as the owner approved them (2026-12-11), verbatim. Seed and test data; the Ruby repo holds the same list in tests/fixtures/survey_examples.json.
 */
import type { SurveyQuestion } from './campaign';

export interface SurveyExample { name: string; goal: string; questions: SurveyQuestion[] }

export const OWNER_EXAMPLES: SurveyExample[] = [
  { name: "CAD users", goal: "Learn what really happens to a Formanova CAD after download, who touches it and what they change, what people did before us, and how often they'll need us again.", questions: [
    { id: "q1", group: 1, must: true, text: "Tell me about the last design you made with Formanova. What was it for?" },
    { id: "q2", group: 1, must: true, text: "What happened to the file after you downloaded it? Walk me through every step until the piece existed." },
    { id: "q3", group: 1, must: true, text: "Who else worked on it after you? A CAD technician, a caster, a client?" },
    { id: "q4", group: 2, must: true, text: "Did you change the model yourself afterwards? In which software, and what did you change?" },
    { id: "q5", group: 3, must: true, text: "Before Formanova, how did you get a design like that made? What did it cost, and how long did it take?" },
    { id: "q6", group: 3, must: true, text: "If Formanova disappeared tomorrow, what would you do instead?" },
    { id: "q7", group: 4, must: true, text: "How often do you need a new design? When do you expect to need the next one?" },
    { id: "q8", group: 4, must: true, text: "Did you notice the IMPROVE button? Did you use it? Why, or why not?" },
    { id: "q9", group: 4, must: true, text: "Have you ever needed the same design in another size, metal or stone? What did you do?" },
    { id: "q10", group: 4, must: true, text: "Was there a moment you nearly gave up on Formanova? What happened?" },
  ] },
  { name: "Photo core", goal: "Learn how people go from Formanova images to real use (website, Instagram, clients), how they choose and find models and backgrounds, and where they lose time.", questions: [
    { id: "q1", group: 1, must: true, text: "Walk me through the last time you used Formanova, from opening it to the images being used somewhere." },
    { id: "q2", group: 1, must: true, text: "Where did those images end up? Your website, Instagram, a client?" },
    { id: "q3", group: 1, must: true, text: "How do you choose which model or background to use for a piece?" },
    { id: "q4", group: 1, must: true, text: "You've uploaded quite a few models and backgrounds. When you come back, how do you find the one you want?" },
    { id: "q5", group: 1, must: true, text: "Do you keep these organized anywhere else, like folders, Google Drive or Lightroom? How?" },
    { id: "q6", group: 1, must: true, text: "Do you shoot for different clients or collections? How do you keep each one looking consistent?" },
    { id: "q7", group: 1, must: true, text: "What do you do with the images after you download them? Edit, rename, sort?" },
    { id: "q8", group: 1, must: true, text: "What takes you the most time in Formanova today?" },
    { id: "q9", group: 1, must: true, text: "If Formanova disappeared tomorrow, what would you lose?" },
  ] },
];
