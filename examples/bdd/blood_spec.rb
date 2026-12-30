# frozen_string_literal: true

require_relative "../rails_reference/application"
require "specdrive/rspec"

Capybara.app = Rails.application
Capybara.server = :puma, { Silent: true }

RSpec.describe "SpecDrive Blood", type: :feature, js: true do
  it "uses the selected driver and isolates two live WebDriver sessions" do
    expect(Capybara.current_driver).to eq(:specdrive_blood)
    visit "/"
    expect(page).to have_css("#expense[data-ready=true]")
    click_button "Add 25 EUR"
    expect(page).to have_css("#total", exact_text: "25")
    fill_in "Email", with: "tester@example.test"
    fill_in "Password", with: "fixture-password"
    click_button "Sign in"
    expect(page).to have_css("#identity", exact_text: "Signed in")
    other = Capybara::Session.new(:specdrive_blood, Rails.application)
    begin
      other.visit("/")
      expect(other).to have_css("#identity", exact_text: "Anonymous")
      expect(other.driver.options[:url]).not_to eq(page.driver.options[:url])
    ensure
      other.driver.quit
    end
    expect(page).to have_css("#identity", exact_text: "Signed in")
    page.reset!
    visit "/"
    expect(page).to have_css("#identity", exact_text: "Anonymous")
  end
end
