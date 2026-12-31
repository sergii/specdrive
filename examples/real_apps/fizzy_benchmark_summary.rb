require "json"

root = ARGV.fetch(0)
def median(values)
  sorted = values.sort
  n = sorted.size
  n.odd? ? sorted[n / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2.0
end

samples = (1..6).map do |i|
  path = File.join(root, "sample-#{i}", "result.json")
  abort "Missing sample #{i}" unless File.file?(path)
  r = JSON.parse(File.read(path))
  expected_order = i.odd? ? %w[browser candidate] : %w[candidate browser]
  abort "Invalid sample #{i}" unless r["status"] == "functional_subset_passed" &&
    r["original_test_unchanged"] && r["helper_restored"] && !r["create_card_diagnostics"] &&
    r["phase_order"] == expected_order
  b, c = %w[browser candidate].map { |phase| r.fetch("phases").fetch(phase).fetch("elapsed_seconds") }
  abort "Invalid elapsed time" unless b.positive? && c.positive?
  { sample: i, order: expected_order.join(","), browser_seconds: b, candidate_seconds: c, speedup: b / c, group: r.fetch("group") }
end
abort "Mixed groups" unless samples.map { |s| s[:group] }.uniq.size == 1
summary = { group: samples.first[:group], samples: samples,
  browser_median_seconds: median(samples.map { |s| s[:browser_seconds] }),
  candidate_median_seconds: median(samples.map { |s| s[:candidate_seconds] }),
  median_paired_speedup: median(samples.map { |s| s[:speedup] }),
  min_paired_speedup: samples.map { |s| s[:speedup] }.min,
  max_paired_speedup: samples.map { |s| s[:speedup] }.max }
File.write(File.join(root, "benchmark.json"), JSON.pretty_generate(summary))
puts "### Fizzy paired benchmark: #{summary[:group]}"
puts "Fresh Rails process per phase; reset outside timing; diagnostics disabled."
puts "| Sample | Order | Chromium (s) | SpecDrive (s) | Chromium / SpecDrive |"
puts "|---|---|---:|---:|---:|"
samples.each { |s| puts format("| %d | %s | %.3f | %.3f | %.3fx |", s[:sample], s[:order], s[:browser_seconds], s[:candidate_seconds], s[:speedup]) }
puts format("Median paired speedup: %.3fx (range %.3f-%.3fx).", summary[:median_paired_speedup], summary[:min_paired_speedup], summary[:max_paired_speedup])
