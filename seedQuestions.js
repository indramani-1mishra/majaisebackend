/**
 * Seed script — Bulk insert questions into MongoDB
 * Run: node seedQuestions.js
 */

require("dotenv").config();
const mongoose = require("mongoose");
const Question = require("./src/modals/questionModel");

const SERVICE_ID = "69e853d9066807660fe9fbfd"; // ← your service ObjectId

const questions = [
  {
    questionText: "What is the normal human body temperature?",
    options: ["35°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 1,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the normal human body temperature?",
    options: ["35°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 1,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the normal human body temperature?",
    options: ["35°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 1,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the normal human body temperature?",
    options: ["35°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 1,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the normal human body temperature?",
    options: ["35°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 1,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the normal human body temperature?",
    options: ["35°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 1,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the normal human body temperature?",
    options: ["35°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 1,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the normal human body temperature?",
    options: ["35°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 1,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the normal human body temperature?",
    options: ["35°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 1,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  },
  {
    questionText: "What is the answer when temperature is zero?",
    options: ["00°C", "37°C", "39°C", "41°C"],
    correctOptionIndex: 0,
    serviceId: SERVICE_ID,
    isActive: true
  }
];

async function seed() {
  try {
    await mongoose.connect(process.env.MONGO_URL);
    console.log("✅ Connected to MongoDB");

    const result = await Question.insertMany(questions);
    console.log(`✅ Successfully inserted ${result.length} questions!`);
    result.forEach((q, i) => console.log(`  ${i + 1}. ${q._id} — ${q.questionText.substring(0, 40)}`));

  } catch (error) {
    console.error("❌ Error:", error.message);
  } finally {
    await mongoose.disconnect();
    console.log("🔌 Disconnected from MongoDB");
  }
}

seed();
