// Curriculum starter catalogue — indicative objectives aligned to EYFS / NC England (spec §6–8, §11, §38).
// These are Study Sprouts practice objectives for supplementary tuition, not official tests.
import type { Subject, YearGroup } from "../src/generated/prisma/enums"

type Obj = { code: string; year: YearGroup; subject: Subject; strand: string; topic: string; description: string; difficulty?: number; prerequisites?: string[]; rubric?: string }

const ks = (y: YearGroup) => (y === "RECEPTION" ? "EYFS" : y === "Y1" || y === "Y2" ? "KS1" : "KS2")
export const keyStage = ks

export const OBJECTIVES: Obj[] = [
  // ── Reception
  { code: "P-R-PA-01", year: "RECEPTION", subject: "PHONICS", strand: "Phonological awareness", topic: "Rhyme", description: "Recognise and continue simple rhymes" },
  { code: "P-R-GP-01", year: "RECEPTION", subject: "PHONICS", strand: "Grapheme–phoneme", topic: "Phase 2 sounds", description: "Say the sound for s, a, t, p, i, n" },
  { code: "P-R-BL-01", year: "RECEPTION", subject: "PHONICS", strand: "Blending", topic: "Oral blending", description: "Orally blend three sounds into a CVC word (e.g. s-a-t → sat)", prerequisites: ["P-R-GP-01"], rubric: "Accurate blend with taught GPCs; oral first; note prompting." },
  { code: "P-R-SG-01", year: "RECEPTION", subject: "PHONICS", strand: "Segmenting", topic: "Oral segmenting", description: "Segment a CVC word into its sounds" },
  { code: "R-R-CO-01", year: "RECEPTION", subject: "READING", strand: "Comprehension", topic: "Story talk", description: "Retell a familiar story using pictures" },
  { code: "M-R-NU-01", year: "RECEPTION", subject: "MATHS", strand: "Number", topic: "Subitising", description: "Subitise quantities up to 5" },
  { code: "M-R-NU-02", year: "RECEPTION", subject: "MATHS", strand: "Number", topic: "Composition", description: "Show the composition of numbers to 5 using two groups", rubric: "Counts total once; explains part–whole; note support." },
  { code: "M-R-NU-03", year: "RECEPTION", subject: "MATHS", strand: "Number", topic: "Number bonds", description: "Know number bonds within 10" },
  { code: "E-R-WR-01", year: "RECEPTION", subject: "ENGLISH", strand: "Writing", topic: "Letter formation", description: "Form recognisable letters with correct starting point" },
  // ── Year 1
  { code: "P-Y1-GP-01", year: "Y1", subject: "PHONICS", strand: "Grapheme–phoneme", topic: "Digraphs", description: "Read common consonant and vowel digraphs (sh, ch, th, ai, ee)" },
  { code: "P-Y1-BL-01", year: "Y1", subject: "PHONICS", strand: "Blending", topic: "Decodable words", description: "Blend sounds to read unfamiliar decodable words (e.g. m-a-p)", prerequisites: ["P-R-BL-01"] },
  { code: "P-Y1-EX-01", year: "Y1", subject: "PHONICS", strand: "Exception words", topic: "Common exception words", description: "Read Year 1 common exception words" },
  { code: "R-Y1-CO-01", year: "Y1", subject: "READING", strand: "Comprehension", topic: "Retelling", description: "Retell a decodable text in sequence" },
  { code: "M-Y1-PV-01", year: "Y1", subject: "MATHS", strand: "Place value", topic: "Numbers to 100", description: "Count, read and write numbers to 100" },
  { code: "M-Y1-AS-01", year: "Y1", subject: "MATHS", strand: "Addition & subtraction", topic: "Bonds within 20", description: "Add within 20 using the make-ten strategy (e.g. 8 + 7)", prerequisites: ["M-R-NU-03"], rubric: "Uses make-ten vs counting all; records independently." },
  { code: "M-Y1-FR-01", year: "Y1", subject: "MATHS", strand: "Fractions", topic: "Halves and quarters", description: "Recognise a half and a quarter of a shape" },
  { code: "E-Y1-SE-01", year: "Y1", subject: "ENGLISH", strand: "Sentences", topic: "Punctuation", description: "Use capital letters and full stops to demarcate sentences" },
  { code: "E-Y1-SE-02", year: "Y1", subject: "ENGLISH", strand: "Sentences", topic: "Conjunctions", description: "Join clauses using 'and'" },
  // ── Year 2
  { code: "P-Y2-AS-01", year: "Y2", subject: "PHONICS", strand: "Alternative spellings", topic: "Alternative graphemes", description: "Read alternative spellings for known sounds (ay/ai/a-e)" },
  { code: "R-Y2-RT-01", year: "Y2", subject: "READING", strand: "Retrieval", topic: "Retrieval", description: "Retrieve explicit information from a short text", rubric: "Accept equivalent wording; follow-up 'why?' is separate inference." },
  { code: "R-Y2-IN-01", year: "Y2", subject: "READING", strand: "Inference", topic: "Simple inference", description: "Make simple inferences using clues in the text", prerequisites: ["R-Y2-RT-01"] },
  { code: "R-Y2-SQ-01", year: "Y2", subject: "READING", strand: "Sequencing", topic: "Sequencing", description: "Sequence events in a story" },
  { code: "M-Y2-PV-01", year: "Y2", subject: "MATHS", strand: "Place value", topic: "Tens and ones", description: "Partition two-digit numbers into tens and ones" },
  { code: "M-Y2-MD-01", year: "Y2", subject: "MATHS", strand: "Multiplication & division", topic: "2, 5 and 10 times tables", description: "Recall multiplication facts for 2, 5 and 10" },
  { code: "M-Y2-MO-01", year: "Y2", subject: "MATHS", strand: "Measurement", topic: "Money", description: "Find combinations of coins that total an amount" },
  { code: "E-Y2-GR-01", year: "Y2", subject: "ENGLISH", strand: "Grammar", topic: "Expanded noun phrases", description: "Use expanded noun phrases to describe" },
  { code: "E-Y2-GR-02", year: "Y2", subject: "ENGLISH", strand: "Grammar", topic: "Tense", description: "Use past and present tense consistently" },
  // ── Year 3
  { code: "R-Y3-WR-01", year: "Y3", subject: "READING", strand: "Word reading", topic: "Morphology", description: "Use prefixes and suffixes to read and understand words" },
  { code: "R-Y3-PR-01", year: "Y3", subject: "READING", strand: "Prediction", topic: "Prediction", description: "Predict what might happen from details stated and implied" },
  { code: "R-Y3-IN-01", year: "Y3", subject: "READING", strand: "Inference", topic: "Inference", description: "Draw inferences about characters' feelings" },
  { code: "M-Y3-PV-01", year: "Y3", subject: "MATHS", strand: "Place value", topic: "Numbers to 1,000", description: "Recognise the place value of each digit in a three-digit number" },
  { code: "M-Y3-AS-01", year: "Y3", subject: "MATHS", strand: "Addition & subtraction", topic: "Column methods", description: "Add two-digit numbers showing a written method (e.g. 47 + 28)", rubric: "1 mark answer; separate strategy evidence; accept valid methods." },
  { code: "M-Y3-MD-01", year: "Y3", subject: "MATHS", strand: "Multiplication & division", topic: "3, 4 and 8 times tables", description: "Recall multiplication facts for 3, 4 and 8" },
  { code: "M-Y3-FR-01", year: "Y3", subject: "MATHS", strand: "Fractions", topic: "Unit and non-unit fractions", description: "Recognise and use unit and non-unit fractions" },
  { code: "M-Y3-FR-02", year: "Y3", subject: "MATHS", strand: "Fractions", topic: "Comparing fractions", description: "Compare fractions with the same denominator", prerequisites: ["M-Y3-FR-01"], rubric: "Denominators equal; larger numerator is greater; use fraction strips." },
  { code: "M-Y3-FR-03", year: "Y3", subject: "MATHS", strand: "Fractions", topic: "Number lines", description: "Place fractions on a number line", prerequisites: ["M-Y3-FR-02"] },
  { code: "E-Y3-WR-01", year: "Y3", subject: "ENGLISH", strand: "Writing", topic: "Paragraphs", description: "Group related ideas into paragraphs" },
  { code: "E-Y3-GR-01", year: "Y3", subject: "ENGLISH", strand: "Grammar", topic: "Conjunctions", description: "Use conjunctions to express time and cause" },
  { code: "P-Y3-SP-01", year: "Y3", subject: "PHONICS", strand: "Targeted support", topic: "Phonics catch-up", description: "Apply taught GPCs to read unfamiliar words accurately" },
  // ── Year 4
  { code: "R-Y4-IN-01", year: "Y4", subject: "READING", strand: "Inference", topic: "Evidence", description: "Explain inferences with evidence from the text" },
  { code: "R-Y4-SU-01", year: "Y4", subject: "READING", strand: "Summarising", topic: "Summarising", description: "Summarise the main ideas of a paragraph" },
  { code: "M-Y4-MD-01", year: "Y4", subject: "MATHS", strand: "Multiplication & division", topic: "Times tables to 12", description: "Recall multiplication facts up to 12 × 12" },
  { code: "M-Y4-PV-01", year: "Y4", subject: "MATHS", strand: "Place value", topic: "Numbers to 10,000", description: "Order and compare numbers beyond 1,000" },
  { code: "M-Y4-DE-01", year: "Y4", subject: "MATHS", strand: "Decimals", topic: "Tenths and hundredths", description: "Recognise decimal equivalents of tenths and hundredths" },
  { code: "M-Y4-AR-01", year: "Y4", subject: "MATHS", strand: "Measurement", topic: "Perimeter and area", description: "Find the area of rectilinear shapes by counting squares" },
  { code: "E-Y4-GR-01", year: "Y4", subject: "ENGLISH", strand: "Grammar", topic: "Fronted adverbials", description: "Use fronted adverbials followed by a comma", rubric: "Comma after fronted adverbial; do not conflate handwriting." },
  { code: "E-Y4-PU-01", year: "Y4", subject: "ENGLISH", strand: "Punctuation", topic: "Apostrophes", description: "Use possessive apostrophes with plural nouns" },
  // ── Year 5
  { code: "R-Y5-TH-01", year: "Y5", subject: "READING", strand: "Themes", topic: "Themes", description: "Identify and discuss themes across a text" },
  { code: "R-Y5-CO-01", year: "Y5", subject: "READING", strand: "Comparison", topic: "Comparing texts", description: "Compare two texts on a similar theme" },
  { code: "M-Y5-FR-01", year: "Y5", subject: "MATHS", strand: "Fractions", topic: "Fractions of amounts", description: "Find non-unit fractions of amounts (e.g. 3/4 of 28)" },
  { code: "M-Y5-PC-01", year: "Y5", subject: "MATHS", strand: "Percentages", topic: "Percentages", description: "Find simple percentages of amounts (e.g. 25% of £48)", prerequisites: ["M-Y5-FR-01"] },
  { code: "M-Y5-PF-01", year: "Y5", subject: "MATHS", strand: "Number", topic: "Primes and factors", description: "Identify multiples, factors and prime numbers" },
  { code: "M-Y5-AN-01", year: "Y5", subject: "MATHS", strand: "Geometry", topic: "Angles", description: "Estimate and measure angles in degrees" },
  { code: "E-Y5-GR-01", year: "Y5", subject: "ENGLISH", strand: "Grammar", topic: "Relative clauses", description: "Use relative clauses beginning with who, which, where" },
  { code: "E-Y5-GR-02", year: "Y5", subject: "ENGLISH", strand: "Grammar", topic: "Modal verbs", description: "Use modal verbs to indicate possibility" },
  { code: "E-Y5-PU-01", year: "Y5", subject: "ENGLISH", strand: "Punctuation", topic: "Parenthesis", description: "Use brackets, dashes or commas for parenthesis" },
  // ── Year 6
  { code: "R-Y6-AU-01", year: "Y6", subject: "READING", strand: "Author's craft", topic: "Language effect", description: "Explain the effect of an author's word choice", rubric: "Inference with word evidence; credit justified interpretations." },
  { code: "R-Y6-FL-01", year: "Y6", subject: "READING", strand: "Author's craft", topic: "Figurative language", description: "Identify and explain figurative language (e.g. personification)" },
  { code: "M-Y6-RA-01", year: "Y6", subject: "MATHS", strand: "Ratio", topic: "Ratio", description: "Solve problems involving ratio (e.g. recipe scaling)", rubric: "Identifies parts correctly; shows method and unit." },
  { code: "M-Y6-AL-01", year: "Y6", subject: "MATHS", strand: "Algebra", topic: "Simple formulae", description: "Use simple formulae and find missing values" },
  { code: "M-Y6-FD-01", year: "Y6", subject: "MATHS", strand: "Fractions, decimals & percentages", topic: "Equivalence", description: "Convert between fractions, decimals and percentages" },
  { code: "M-Y6-ST-01", year: "Y6", subject: "MATHS", strand: "Statistics", topic: "Mean", description: "Calculate and interpret the mean" },
  { code: "E-Y6-GR-01", year: "Y6", subject: "ENGLISH", strand: "Grammar", topic: "Passive voice", description: "Use the passive voice to affect presentation" },
  { code: "E-Y6-RG-01", year: "Y6", subject: "ENGLISH", strand: "Register", topic: "Formal and informal", description: "Choose formal or informal register for purpose" },
]

export const ITEMS = [
  { objective: "M-R-NU-02", prompt: "Show 4 using two groups of counters.", expected: ["1 + 3", "2 + 2", "3 + 1", "4 + 0"], worked: "1 + 3; 2 + 2; 3 + 1 (and other valid compositions).", rubric: "Oral/practical; observe total; no timer; record prompt and independence.", auto: false },
  { objective: "P-Y1-BL-01", prompt: "Blend 'm-a-p' using known sounds.", expected: ["map"], worked: "map", rubric: "Observe oral blending, taught GPCs, accuracy and support. Do not score vocabulary inference.", auto: true },
  { objective: "R-Y2-RT-01", prompt: "\"The kitten hid under the bed when the thunder boomed.\" Where did the kitten hide?", expected: ["under the bed", "beneath the bed"], worked: "Under the bed.", rubric: "Retrieval; accept equivalent wording.", auto: true },
  { objective: "M-Y3-AS-01", prompt: "47 + 28. Show your working.", expected: ["75"], worked: "75; e.g. 47 + 20 + 8.", rubric: "1 mark answer; separate strategy evidence; accept valid methods.", auto: true },
  { objective: "M-Y3-FR-02", prompt: "Which is greater: 2/6 or 5/6? Explain how you know.", expected: ["5/6"], worked: "5/6 — equal wholes, equal-size sixths; 5 parts is more than 2.", rubric: "Answer plus reasoning about same denominator.", auto: true },
  { objective: "E-Y4-GR-01", prompt: "Add punctuation: After lunch we played outside.", expected: ["After lunch, we played outside."], worked: "After lunch, we played outside.", rubric: "Comma after fronted adverbial.", auto: true },
  { objective: "M-Y5-FR-01", prompt: "What is 3/4 of 28?", expected: ["21"], worked: "21; 28 ÷ 4 × 3.", rubric: "Check denominator meaning and multiplicative strategy.", auto: true },
  { objective: "M-Y5-PC-01", prompt: "Find 25% of £48.", expected: ["£12", "12"], worked: "25% = 1/4; £48 ÷ 4 = £12.", rubric: "Equivalent fraction and correct units.", auto: true },
  { objective: "M-Y6-RA-01", prompt: "A recipe uses flour:sugar = 3:2. For 450 g flour, how much sugar?", expected: ["300g", "300 g", "300"], worked: "1 part = 150 g; sugar = 2 × 150 g = 300 g.", rubric: "Identifies parts; shows method and unit.", auto: true },
  { objective: "R-Y6-FL-01", prompt: "Explain: \"The wind whispered through the trees.\"", expected: [], worked: "Personification creates a quiet or gentle sound/mood; accept justified alternatives.", rubric: "Technique + supported explanation; human review.", auto: false },
  { objective: "M-Y1-AS-01", prompt: "8 + 7 = ? Show how you made ten.", expected: ["15"], worked: "Split 7 into 2 + 5; 8 + 2 = 10; 10 + 5 = 15.", rubric: "Make-ten strategy vs counting all.", auto: true },
  { objective: "R-Y2-IN-01", prompt: "\"Mia took her coat. Dark clouds covered the sky.\" Why did Mia take her coat?", expected: [], worked: "It might rain — the dark clouds are a clue.", rubric: "Accept plausible answer linked to the text.", auto: false },
]

export const STANDARD_SECTIONS = [
  { key: "welcome", title: "Welcome, settle, register", minutes: 5, notes: "Attendance, collection alerts, optional mood check-in." },
  { key: "retrieval", title: "Retrieval / phonics / fluency", minutes: 7, notes: "Prior objectives; quick oral or number warm-up." },
  { key: "model", title: "I do: model and worked example", minutes: 10, notes: "Display objective and method; manipulatives or text." },
  { key: "guided", title: "We do: guided practice", minutes: 13, notes: "Prompt, explain, capture misconceptions." },
  { key: "independent", title: "You do: workbook exercises", minutes: 15, notes: "Up to four personalised tasks; observe independence." },
  { key: "review", title: "Review / exit question", minutes: 7, notes: "Mark, capture evidence and next target." },
  { key: "packaway", title: "Pack away and collection", minutes: 3, notes: "Homework, report notes, authorised pickup." },
]

export const RECEPTION_SECTIONS = [
  { key: "welcome", title: "Welcome circle and register", minutes: 5, notes: "Settle; name song; collection alerts." },
  { key: "oral", title: "Oral play: sounds and rhymes", minutes: 8, notes: "Listening games, rhyme, oral blending." },
  { key: "model", title: "Model with manipulatives", minutes: 8, notes: "Counters, magnetic letters, picture cards." },
  { key: "movement", title: "Movement break", minutes: 4, notes: "Action rhyme or sound hunt." },
  { key: "practice", title: "Short practical task", minutes: 12, notes: "Brief, hands-on; avoid workbook-only time." },
  { key: "review", title: "Share and celebrate effort", minutes: 5, notes: "Capture observations; next step." },
  { key: "packaway", title: "Pack away and collection", minutes: 3, notes: "Authorised pickup." },
]
