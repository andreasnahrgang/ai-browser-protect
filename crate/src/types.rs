use serde::{de, Deserialize, Deserializer, Serialize, Serializer};

/// Entity types that the detection pipeline can identify.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum EntityType {
    Person,
    Email,
    Phone,
    CreditCard,
    Ssn,
    Iban,
    IpAddress,
    Location,
    Organization,
    Address,
    Url,
    Username,
    Password,
    BankAccount,
    Date,
    Misc,
    ProjectCode,
    TicketId,
    InternalRef,
    CustomSecret,
}

impl EntityType {
    pub fn label(&self) -> &str {
        match self {
            EntityType::Person => "PERSON",
            EntityType::Email => "EMAIL",
            EntityType::Phone => "PHONE",
            EntityType::CreditCard => "CREDIT_CARD",
            EntityType::Ssn => "SSN",
            EntityType::Iban => "IBAN",
            EntityType::IpAddress => "IP_ADDRESS",
            EntityType::Location => "LOCATION",
            EntityType::Organization => "ORGANIZATION",
            EntityType::Address => "ADDRESS",
            EntityType::Url => "URL",
            EntityType::Username => "USERNAME",
            EntityType::Password => "PASSWORD",
            EntityType::BankAccount => "BANK_ACCOUNT",
            EntityType::Date => "DATE",
            EntityType::Misc => "MISC",
            EntityType::ProjectCode => "PROJECT_CODE",
            EntityType::TicketId => "TICKET_ID",
            EntityType::InternalRef => "INTERNAL_REF",
            EntityType::CustomSecret => "CUSTOM_SECRET",
        }
    }
}

// The TS/WASM wire contract carries entity types as bare label strings
// (see tests below); CustomSecret's payload never crosses the boundary.
impl Serialize for EntityType {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.label())
    }
}

impl<'de> Deserialize<'de> for EntityType {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let label = String::deserialize(deserializer)?;
        match label.as_str() {
            "PERSON" => Ok(EntityType::Person),
            "EMAIL" => Ok(EntityType::Email),
            "PHONE" => Ok(EntityType::Phone),
            "CREDIT_CARD" => Ok(EntityType::CreditCard),
            "SSN" => Ok(EntityType::Ssn),
            "IBAN" => Ok(EntityType::Iban),
            "IP_ADDRESS" => Ok(EntityType::IpAddress),
            "LOCATION" => Ok(EntityType::Location),
            "ORGANIZATION" => Ok(EntityType::Organization),
            "ADDRESS" => Ok(EntityType::Address),
            "URL" => Ok(EntityType::Url),
            "USERNAME" => Ok(EntityType::Username),
            "PASSWORD" => Ok(EntityType::Password),
            "BANK_ACCOUNT" => Ok(EntityType::BankAccount),
            "DATE" => Ok(EntityType::Date),
            "MISC" => Ok(EntityType::Misc),
            "PROJECT_CODE" => Ok(EntityType::ProjectCode),
            "TICKET_ID" => Ok(EntityType::TicketId),
            "INTERNAL_REF" => Ok(EntityType::InternalRef),
            "CUSTOM_SECRET" => Ok(EntityType::CustomSecret(String::new())),
            _ => Err(de::Error::custom(format!("unknown entity type: {label}"))),
        }
    }
}

/// The source stage that produced this detection.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DetectionSource {
    Regex,
    Ner,
    Manual,
}

/// A detected PII span within the input text.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PiiSpan {
    /// Byte offset of the start of the span in the original text.
    pub start: usize,
    /// Byte offset of the end of the span (exclusive) in the original text.
    pub end: usize,
    /// The entity type detected.
    pub entity_type: EntityType,
    /// Confidence score in [0.0, 1.0].
    pub score: f64,
    /// The matched text fragment.
    pub text: String,
    /// Which detection stage produced this span.
    pub source: DetectionSource,
    /// Company-rule ID that produced the span, when applicable.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rule_id: Option<String>,
    /// Optional custom label for a CUSTOM_SECRET rule.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub custom_entity_type: Option<String>,
}

impl PiiSpan {
    pub fn new(
        start: usize,
        end: usize,
        entity_type: EntityType,
        score: f64,
        text: String,
        source: DetectionSource,
    ) -> Self {
        Self {
            start,
            end,
            entity_type,
            score,
            text,
            source,
            rule_id: None,
            custom_entity_type: None,
        }
    }

    /// Check if this span overlaps with another.
    pub fn overlaps(&self, other: &PiiSpan) -> bool {
        self.start < other.end && other.start < self.end
    }
}

/// Configuration for the detection pipeline.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PipelineConfig {
    /// Minimum confidence score to include a span in results.
    pub min_confidence: f64,
    /// Boost applied to spans with nearby context words.
    pub context_boost: f64,
    /// Number of tokens to scan on each side for context words.
    pub context_window: usize,
    /// Whether NER is enabled (requires model to be loaded).
    pub ner_enabled: bool,
}

impl Default for PipelineConfig {
    fn default() -> Self {
        Self {
            min_confidence: 0.5,
            context_boost: 0.15,
            context_window: 5,
            ner_enabled: false,
        }
    }
}

#[derive(Debug, Default, Deserialize)]
pub struct PipelineConfigOverrides {
    pub min_confidence: Option<f64>,
    pub context_boost: Option<f64>,
    pub context_window: Option<usize>,
    pub ner_enabled: Option<bool>,
}

impl PipelineConfig {
    pub fn from_json_or_default(config_json: &str) -> Self {
        if config_json.is_empty() {
            return Self::default();
        }

        let overrides: PipelineConfigOverrides = match serde_json::from_str(config_json) {
            Ok(overrides) => overrides,
            Err(_) => return Self::default(),
        };

        let mut config = Self::default();
        if let Some(min_confidence) = overrides.min_confidence {
            config.min_confidence = min_confidence;
        }
        if let Some(context_boost) = overrides.context_boost {
            config.context_boost = context_boost;
        }
        if let Some(context_window) = overrides.context_window {
            config.context_window = context_window;
        }
        if let Some(ner_enabled) = overrides.ner_enabled {
            config.ner_enabled = ner_enabled;
        }
        config
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALL_ENTITY_TYPES: &[EntityType] = &[
        EntityType::Person,
        EntityType::Email,
        EntityType::Phone,
        EntityType::CreditCard,
        EntityType::Ssn,
        EntityType::Iban,
        EntityType::IpAddress,
        EntityType::Location,
        EntityType::Organization,
        EntityType::Address,
        EntityType::Url,
        EntityType::Username,
        EntityType::Password,
        EntityType::BankAccount,
        EntityType::Date,
        EntityType::Misc,
        EntityType::ProjectCode,
        EntityType::TicketId,
        EntityType::InternalRef,
        EntityType::CustomSecret,
    ];

    #[test]
    fn entity_type_labels_serialize_in_contract_format() {
        for entity_type in ALL_ENTITY_TYPES {
            let serialized = serde_json::to_string(entity_type).unwrap();
            assert_eq!(serialized, format!("\"{}\"", entity_type.label()));
        }
    }

    #[test]
    fn new_entity_types_deserialize_from_typescript_contract_values() {
        let cases = [
            ("\"ADDRESS\"", EntityType::Address),
            ("\"URL\"", EntityType::Url),
            ("\"USERNAME\"", EntityType::Username),
            ("\"PASSWORD\"", EntityType::Password),
            ("\"BANK_ACCOUNT\"", EntityType::BankAccount),
            ("\"PROJECT_CODE\"", EntityType::ProjectCode),
            ("\"TICKET_ID\"", EntityType::TicketId),
            ("\"INTERNAL_REF\"", EntityType::InternalRef),
            ("\"CUSTOM_SECRET\"", EntityType::CustomSecret),
        ];

        for (json, expected) in cases {
            let actual: EntityType = serde_json::from_str(json).unwrap();
            assert_eq!(actual, expected);
        }
    }

    #[test]
    fn pipeline_config_accepts_partial_json_overrides() {
        let config = PipelineConfig::from_json_or_default(r#"{"ner_enabled":true}"#);

        assert!(config.ner_enabled);
        assert_eq!(
            config.min_confidence,
            PipelineConfig::default().min_confidence
        );
        assert_eq!(
            config.context_boost,
            PipelineConfig::default().context_boost
        );
        assert_eq!(
            config.context_window,
            PipelineConfig::default().context_window
        );
    }
}
