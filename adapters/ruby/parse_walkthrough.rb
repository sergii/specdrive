# Reject ambiguous wire JSON before metadata validation.
require "json"
module WalkthroughJSON
  class UniqueObject < Hash
    def []=(key, value)
      raise ArgumentError, "Invalid walkthrough JSON: duplicate key" if key?(key)
      super
    end
  end
  def self.parse(bytes)
    raise ArgumentError, "Invalid walkthrough JSON: byte limit" unless bytes.is_a?(String) && bytes.bytesize <= 256 * 1024
    raw = bytes.dup.force_encoding(Encoding::UTF_8)
    raise ArgumentError, "Invalid walkthrough JSON: UTF-8 or BOM" unless raw.valid_encoding? && !raw.start_with?("\uFEFF")
    value = JSON.parse(raw, object_class: UniqueObject, max_nesting: 64, allow_nan: false)
    inspect_value(value)
    value
  end
  def self.inspect_value(value)
    case value
    when String
      raise ArgumentError, "Invalid walkthrough JSON: Unicode scalar" unless value.valid_encoding?
    when Numeric
      raise ArgumentError, "Invalid walkthrough JSON: numeric range" unless value.finite? && value.abs <= 9_007_199_254_740_991
    when Hash
      value.each { |key, item| inspect_value(key); inspect_value(item) }
    when Array
      value.each { |item| inspect_value(item) }
    end
  end
end
