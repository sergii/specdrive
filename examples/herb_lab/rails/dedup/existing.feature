@existing
Feature: Open pet cards
  Background:
    Given Milo and Luna are listed

  Scenario Outline: Existing pet card behavior
    When I open <pet>'s card
    Then The result displays <pet>

    Examples:
      | pet  |
      | Milo |
      | Luna |
