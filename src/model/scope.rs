/// Whose use a query covers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Scope {
    All,
    Company,
    Personal,
}

impl Scope {
    pub fn parse(s: Option<&str>) -> Scope {
        match s {
            Some("company") => Scope::Company,
            Some("personal") => Scope::Personal,
            _ => Scope::All,
        }
    }

    /// The team to filter on, or None for everything.
    pub fn team(self) -> Option<&'static str> {
        match self {
            Scope::All => None,
            Scope::Company => Some("company"),
            Scope::Personal => Some("personal"),
        }
    }
}
