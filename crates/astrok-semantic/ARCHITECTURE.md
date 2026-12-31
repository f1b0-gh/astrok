# astrok-semantic architecture

A host may let a reader inspect one edition or compare two approved editions. This library keeps
that permission boundary around semantic operations.

## Operation and ownership

The host supplies the selection. Admission checks establish which edition or pair the operation can
use. The comparison works on that admitted selection. If either side falls outside the approved
scope, the comparison must stop before producing a result.

[Entry point](src/lib.rs) · [Checks](tests/admission.rs) · [Package manifest](Cargo.toml)
