# AF3 Stop 1: where the `analyze` code runs (23 Dec 2026)

**What runs there:** short Python the Copilot writes (pandas, numpy, matplotlib, openpyxl) over
files that Ally's code has already masked, for one org at a time. Out come tables and charts. The
code has no network and no secrets. The worst case is a prompt-injected or buggy script that tries
to escape, hang the host or read another run's files.

## The two options

| | **Incus container** (ephemeral, unprivileged, no network device) | **microVM** (Firecracker or Cloud Hypervisor) |
|---|---|---|
| Isolation | Namespaces, cgroups, seccomp and AppArmor, with root mapped to an unprivileged host uid. The kernel is shared, so an escape needs a kernel exploit from inside a box with no network and dropped capabilities. | Its own kernel behind KVM: an escape needs a hypervisor bug. Clearly stronger. |
| Start time | About 1–2 s from a cached image on a copy-on-write pool. Ephemeral instances are deleted on stop. | About 0.2–0.5 s for the VM. Building the rootfs and wiring the jailer costs more than the boot itself. |
| Memory | Only what the script uses, plus a few MB. | The guest's memory is set aside per run (512 MB here), plus about 5 MB for the VMM. |
| On a Mac | Not native: it needs a Linux VM (Colima or Lima). The same OCI image runs under **Docker** with equal flags, which is what we'd use. | Firecracker doesn't run on macOS. It needs a Linux VM with nested virtualisation (M3 or later, macOS 15+). It's possible on this M5, but fiddly for every developer. |
| In CI | Docker on GitHub's Linux runners, with the same image and flags as local. | It needs `/dev/kvm`, which only some GitHub runner types offer (to be checked). Otherwise CI would test a different runtime than production. |
| On our servers | Incus is **already there** (Ansible roles, Terraform). We add one project, `sandbox`, restricted to unprivileged containers with NICs blocked and instance limits, and a TLS client certificate limited to that project. | KVM is on the bare metal, but our app containers run privileged inside Incus. A microVM runner needs its own host-level service, a kernel and rootfs build pipeline, and the jailer. That's a new thing to run, patch and monitor. |
| Ops cost | Low: one Incus project, one image build, one trust certificate. | High: a new runtime, kernel updates, image pipeline and on-call knowledge. |
| Later | Switching to `incus launch --vm` (a QEMU VM, boots in about 5–10 s) is one flag behind the same runner interface. | — |

## Recommendation: an Incus container on our servers, Docker locally and in CI

All three run the **same OCI image** (Python 3.12, pinned pandas, numpy, matplotlib, openpyxl;
read-only; user `65534`). Every run gets the same limits:

- no network device;
- read-only root, `/work` as a 64 MB tmpfs, output capped at 2 MB;
- 1 CPU, 512 MB of memory, 64 processes, 20 s wall time;
- all capabilities dropped, `no-new-privileges`;
- fresh per run, deleted after;
- one org per run, since the masked inputs are a single org's.

The code calls one `SandboxRuntime` interface, with `docker` and `incus` behind it. Moving to
microVMs later is a new implementation of that interface, not a redesign.

**Why not a microVM now.** Its stronger boundary protects against kernel exploits. Our inputs are
masked and single-org, our outputs are numbers and charts, and the box has no network, so a kernel
exploit is the only way out. Against that, a microVM would put a different runtime on laptops, in
CI and in production, and add a service nobody runs today. I would revisit it if we ever run code
that **builders** upload themselves, rather than code the Copilot writes over masked data.

**What I need from you:** pick **Incus container** (recommended) or **microVM**. Until then I'm
building what doesn't depend on the choice: the `analyze` interface and receipt, masking and its
tests, the output format, and the hostile-code suite, which runs against the Docker runtime.
