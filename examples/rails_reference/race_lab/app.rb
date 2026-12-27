abort "Test only" unless ENV["RAILS_ENV"] == "test"
require_relative "../application"
require "securerandom"

# Only the disposable reference SQLite database is used in this process.
ActiveRecord::Schema.define do
  create_table :race_orders do |t|
    t.string :cart, null: false
    t.string :dedupe_key
  end
  add_index :race_orders, :dedupe_key, unique: true
end

class RaceOrder < ActiveRecord::Base
end

class RaceLabController < ActionController::Base
  protect_from_forgery with: :exception
  self.forgery_protection_origin_check = true

  def index
    session[:cart] = SecureRandom.hex(12)
    session[:fixed] = params[:version] == "fixed"
    render inline: File.read(File.join(__dir__, "page.html.erb")),
      locals: { gate: File.read(File.join(__dir__, "gate.js")) }
  end

  def cities
    render json: { city: { "UA" => "Kyiv", "DE" => "Berlin", "FR" => "Paris" }.fetch(params[:country]) }
  end

  def orders
    cart = session.fetch(:cart)
    order = if session[:fixed]
      RaceOrder.create_or_find_by!(dedupe_key: cart) { |record| record.cart = cart }
    else
      RaceOrder.create!(cart: cart)
    end
    render json: { id: order.id }
  end
end

Rails.application.routes.draw do
  get "/race", to: "race_lab#index"
  get "/cities", to: "race_lab#cities"
  post "/orders", to: "race_lab#orders"
end
