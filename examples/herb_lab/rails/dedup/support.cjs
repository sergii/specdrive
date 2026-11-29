// Fixture only: dry run must not execute any step.
const { defineStep } = require("@cucumber/cucumber");
defineStep(/^.*$/, () => { throw new Error("Dry-run fixture step executed"); });
