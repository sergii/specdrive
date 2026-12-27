require "json"
reference = nil
%w[blood chrome].product(%w[discover replay]).each do |engine, phase|
  rows = JSON.parse(File.read("results/#{engine}-#{phase}.json")).fetch("rows")
  raise "Wrong case count" unless rows.size == 16
  %w[buggy fixed].each do |version|
    address, checkout = rows.select { |r| r["version"] == version }.partition { |r| r["case"] == "address" }
    raise "Missing permutation" unless address.map { |r| r["order"] }.sort == [0, 1, 2].permutation.to_a
    address.each do |r|
      order = r.fetch("order")
      expected = version == "fixed" ? "Paris" : %w[Kyiv Berlin Paris].fetch(order.last)
      raise r.inspect unless r["country"] == "FR" && r["city"] == expected && r["pass"] == (expected == "Paris")
    end
    raise "Missing checkout control" unless checkout.map { |r| r["overlap"] } == [false, true]
    checkout.each do |r|
      expected = version == "buggy" && r["overlap"] ? 2 : 1
      raise r.inspect unless r["orders"] == expected && r["pass"] == (expected == 1)
    end
  end
  rows.each do |r|
    ids = (0...r.fetch("requests").size).to_a
    raise r.inspect unless r["errors"] == [] && r["ready"].sort == ids &&
      r["settled"] == r["delivered"] && r["delivered"] == r.fetch("order", ids)
  end
  # Network readiness may differ across runs. The applied schedule must match.
  normalized = rows.map { |r| r.reject { |key, _| key == "ready" } }
  reference ||= normalized
  raise "Replay or engine mismatch" unless normalized == reference
  puts "#{engine} #{phase}: all 16 outcomes verified"
end
