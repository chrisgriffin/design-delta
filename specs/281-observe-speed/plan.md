# Plan: Observe a heavy page in seconds, not two minutes

The change is in `src/sources/rendered/probe.mjs`; the snapshot does not
change. Setting the properties only near the component was ruled out: a token
declared through another on `:root`, or a color inherited from `body`, moves
only when the change is made above it. So was halving a group of properties
that moves a style: the parts of one `font` in the same half void it together,
and its family then reads as not moving.

ADR-007 gets a line under § 1, since what is hidden is part of the method.
