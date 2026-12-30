# Compare an existing Rails feature with Blood Browser

Use the same Capybara test with your existing Chrome configuration and the
experimental `:specdrive_blood` driver. This path uses the Selenium Ruby client
and a local Blood WebDriver. It does not need ChromeDriver to run Blood.

## 1. Install in the consuming project

Use Ruby 3.3+, a current Node 22 or 24 and npm. Use Linux with glibc and a
supported CPU (x64 with AVX2 or compatible arm64), or native arm64 Node on
an Apple silicon Mac. The pinned package has no Intel macOS browser. Test
trusted fixtures in an isolated environment. Blood does not provide Chrome's
security sandbox.

Add the first line to the test group in your Gemfile. Keep existing Selenium
and Puma declarations if present. For new entries, an example is below.

```ruby
group :test do
  gem "specdrive", git: "https://github.com/sergii/specdrive.git", branch: "feature/blood-capybara", require: false
  gem "selenium-webdriver", "~> 4.8", require: false
  gem "puma", require: false
end
```

Keep your existing RSpec, Capybara and Turnip setup. Bundler pins the Git
revision in Gemfile.lock. To use a local checkout instead, replace the
specdrive line with `gem "specdrive", path: "../specdrive", require: false`
and clone the branch into that path.

```sh
bundle install
bundle exec specdrive setup --blood
bundle exec specdrive doctor --blood
```

Setup installs the pinned npm dependency in a separate user cache. It runs
npm ci with lifecycle scripts disabled, then checks the installed version.
No project package.json or node_modules changes are needed. The doctor opens
a real WebDriver session and checks a local page. Tests never install packages
or silently fall back to Chrome. Set SPECDRIVE_RUNTIME_HOME to relocate the
cache. Repeat setup after changing the pinned dependency or CI image.

## 2. Run the same feature in separate processes

Use a test database and your existing asset build. Replace the example path.
If turnip/rspec is already loaded by .rspec, its extra require is harmless.

```sh
feature=spec/features/expenses.feature
bundle exec rspec -r turnip/rspec "$feature"
SPECDRIVE_DRIVER=specdrive_blood bundle exec rspec -r turnip/rspec -r specdrive/rspec "$feature"
```

The first command preserves your normal driver. To force a registered
Selenium driver for both ordinary and JS examples, use its actual name.

```sh
SPECDRIVE_DRIVER=selenium_chrome_headless bundle exec rspec -r turnip/rspec -r specdrive/rspec "$feature"
```

For a plain RSpec feature spec omit the Turnip require.

```sh
SPECDRIVE_DRIVER=specdrive_blood bundle exec rspec -r specdrive/rspec spec/features/expenses_spec.rb
```

The optional RSpec helper selects Capybara's default and JavaScript drivers
before the suite only when SPECDRIVE_DRIVER is set. It does not replace steps,
Rails system-spec driven_by hooks, explicit driver tags, custom sessions or
direct calls to Selenium. For example, a Turnip @selenium tag or RSpec
driver: :selenium can override the suite setting. Check `Capybara.current_driver`
inside a step if needed. If your app uses WebMock, permit the local WebDriver
and Capybara app connections. Keep the existing database cleanup strategy.

## 3. Try the DOM engines when appropriate

```sh
bundle exec specdrive setup
bundle exec specdrive doctor
SPECDRIVE_DRIVER=specdrive SPECDRIVE_ENGINE=happy-dom bundle exec rspec -r turnip/rspec -r specdrive/rspec "$feature"
SPECDRIVE_DRIVER=specdrive SPECDRIVE_ENGINE=jsdom31 bundle exec rspec -r turnip/rspec -r specdrive/rspec "$feature"
```

The default DOM engine is jsdom 26. These engines use a Rack app and need
compatible JavaScript assets. Keep a Chrome control for layout, pointer
behavior and important user flows. Blood is a Capybara driver, so setting
SPECDRIVE_ENGINE=blood on a native Specdrive::Session is unsupported.
The DOM scheduler, recording and replay do not automatically apply to Blood.

## Explicit integration and CI

For manual registration load `require "specdrive/capybara"`. Use
`driven_by :specdrive_blood` in a Rails system test or
`Capybara::Session.new(:specdrive_blood, Rails.application)` and quit the
driver in ensure. Each driver starts its own process lazily on loopback
with an OS-assigned port. Capybara resets it between examples and quits it at
exit. Create sessions after forking. There is no separate service to start.
Blood inherits BLOOD_JS_JIT. Compare `BLOOD_JS_JIT=0` with the default on
your own workload before deciding which to keep.

To run the integration checks from this repository, use the following commands.

```sh
npm install
npm run build:reference
export RAILS_ENV=test BUNDLE_GEMFILE=examples/bdd/blood.gemfile
bundle install
bundle exec specdrive setup --blood
bundle exec specdrive doctor --blood
SPECDRIVE_DRIVER=specdrive_blood bundle exec rspec -I examples/bdd -r turnip/rspec -r specdrive/rspec examples/bdd/features/expenses.feature examples/bdd/blood_spec.rb
```
