export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          changed_fields: string[]
          id: string
          new_data: Json | null
          old_data: Json | null
          reason: string | null
          record_id: string | null
          table_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          changed_fields?: string[]
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          reason?: string | null
          record_id?: string | null
          table_name: string
          user_id: string
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          changed_fields?: string[]
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          reason?: string | null
          record_id?: string | null
          table_name?: string
          user_id?: string
        }
        Relationships: []
      }
      checkins: {
        Row: {
          at: string
          certainty: string
          change_reason: string | null
          created_at: string
          dose_entry_id: string | null
          id: string
          kind: string
          notes: string
          overall: string
          related_dose_ids: string[]
          scores: NonNullable<Json>
          sleep: NonNullable<Json>
          timezone: string
          updated_at: string
          user_id: string
          vital_sign_id: string | null
        }
        ComputedFields: never
        Insert: {
          at?: string
          certainty?: string
          change_reason?: string | null
          created_at?: string
          dose_entry_id?: string | null
          id?: string
          kind?: string
          notes?: string
          overall?: string
          related_dose_ids?: string[]
          scores?: NonNullable<Json>
          sleep?: NonNullable<Json>
          timezone?: string
          updated_at?: string
          user_id: string
          vital_sign_id?: string | null
        }
        Update: {
          at?: string
          certainty?: string
          change_reason?: string | null
          created_at?: string
          dose_entry_id?: string | null
          id?: string
          kind?: string
          notes?: string
          overall?: string
          related_dose_ids?: string[]
          scores?: NonNullable<Json>
          sleep?: NonNullable<Json>
          timezone?: string
          updated_at?: string
          user_id?: string
          vital_sign_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "checkins_dose_entry_id_fkey"
            columns: ["dose_entry_id"]
            isOneToOne: false
            referencedRelation: "dose_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkins_dose_entry_id_fkey"
            columns: ["dose_entry_id"]
            isOneToOne: false
            referencedRelation: "exposure_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkins_vital_sign_id_fkey"
            columns: ["vital_sign_id"]
            isOneToOne: false
            referencedRelation: "vital_signs"
            referencedColumns: ["id"]
          },
        ]
      }
      clinical_patients: {
        Row: {
          age: number | null
          archived: boolean
          care_notes: string
          code: string
          cognitive_baseline: string
          confirmed_diagnoses: NonNullable<Json>
          created_at: string
          current_treatment: string
          display_label: string
          id: string
          neurodevelopmental: string
          psychiatric: string
          risk_history: string
          safety_plan: string
          substance_use_history: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          age?: number | null
          archived?: boolean
          care_notes?: string
          code: string
          cognitive_baseline?: string
          confirmed_diagnoses?: NonNullable<Json>
          created_at?: string
          current_treatment?: string
          display_label?: string
          id?: string
          neurodevelopmental?: string
          psychiatric?: string
          risk_history?: string
          safety_plan?: string
          substance_use_history?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          age?: number | null
          archived?: boolean
          care_notes?: string
          code?: string
          cognitive_baseline?: string
          confirmed_diagnoses?: NonNullable<Json>
          created_at?: string
          current_treatment?: string
          display_label?: string
          id?: string
          neurodevelopmental?: string
          psychiatric?: string
          risk_history?: string
          safety_plan?: string
          substance_use_history?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      clinical_profiles: {
        Row: {
          age: number | null
          allergies: string
          cardiovascular: string
          change_reason: string | null
          concomitant_meds: string
          created_at: string
          display_name: string
          documented_tolerance: string
          genotype: string
          height_cm: number | null
          hepatic: string
          id: string
          import_batch_id: string | null
          legacy_id: string | null
          legacy_owner_id: string | null
          legacy_payload: Json | null
          legacy_updated_at: string | null
          metabolic: string
          neurological: string
          notes: string
          pregnancy_lactation: string
          psychiatric: string
          qt: string
          renal: string
          respiratory: string
          seizures: string
          sensitivity: string
          settings: NonNullable<Json>
          source_system: string
          updated_at: string
          user_id: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          age?: number | null
          allergies?: string
          cardiovascular?: string
          change_reason?: string | null
          concomitant_meds?: string
          created_at?: string
          display_name?: string
          documented_tolerance?: string
          genotype?: string
          height_cm?: number | null
          hepatic?: string
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          metabolic?: string
          neurological?: string
          notes?: string
          pregnancy_lactation?: string
          psychiatric?: string
          qt?: string
          renal?: string
          respiratory?: string
          seizures?: string
          sensitivity?: string
          settings?: NonNullable<Json>
          source_system?: string
          updated_at?: string
          user_id?: string
          weight_kg?: number | null
        }
        Update: {
          age?: number | null
          allergies?: string
          cardiovascular?: string
          change_reason?: string | null
          concomitant_meds?: string
          created_at?: string
          display_name?: string
          documented_tolerance?: string
          genotype?: string
          height_cm?: number | null
          hepatic?: string
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          metabolic?: string
          neurological?: string
          notes?: string
          pregnancy_lactation?: string
          psychiatric?: string
          qt?: string
          renal?: string
          respiratory?: string
          seizures?: string
          sensitivity?: string
          settings?: NonNullable<Json>
          source_system?: string
          updated_at?: string
          user_id?: string
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "clinical_profiles_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      dose_entries: {
        Row: {
          alcohol_abv_percent: number | null
          alcohol_beverage_name: string
          alcohol_beverage_type: string
          alcohol_consumed_volume_ml: number | null
          alcohol_container_volume_ml: number | null
          alcohol_ethanol_grams: number | null
          alcohol_pure_ethanol_ml: number | null
          amount: string
          archived: boolean
          at: string
          change_reason: string | null
          context: string
          created_at: string
          demo: boolean
          effective_dose: Json | null
          effects: string
          estimated_dose_sd: number | null
          external_source_id: string | null
          formulation: string
          formulation_id: string | null
          hidden_in_timeline: boolean
          id: string
          import_batch_id: string | null
          information_origin: string
          is_background_med: boolean
          is_dose_estimate: boolean
          is_unknown_dose: boolean
          legacy_id: string | null
          legacy_owner_id: string | null
          legacy_payload: Json | null
          legacy_updated_at: string | null
          meal_context: NonNullable<Json>
          notes: string
          product_snapshot: Json | null
          route: string
          session_id: string | null
          source_label: string
          source_system: string
          stomach_fullness: string | null
          substance_id: string | null
          substance_name: string
          symptoms: string
          tags: string[]
          timezone: string
          tolerance_context: string
          unit: string
          updated_at: string
          user_id: string
          volume_ml: number | null
        }
        ComputedFields: never
        Insert: {
          alcohol_abv_percent?: number | null
          alcohol_beverage_name?: string
          alcohol_beverage_type?: string
          alcohol_consumed_volume_ml?: number | null
          alcohol_container_volume_ml?: number | null
          alcohol_ethanol_grams?: number | null
          alcohol_pure_ethanol_ml?: number | null
          amount?: string
          archived?: boolean
          at: string
          change_reason?: string | null
          context?: string
          created_at?: string
          demo?: boolean
          effective_dose?: Json | null
          effects?: string
          estimated_dose_sd?: number | null
          external_source_id?: string | null
          formulation?: string
          formulation_id?: string | null
          hidden_in_timeline?: boolean
          id?: string
          import_batch_id?: string | null
          information_origin?: string
          is_background_med?: boolean
          is_dose_estimate?: boolean
          is_unknown_dose?: boolean
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          meal_context?: NonNullable<Json>
          notes?: string
          product_snapshot?: Json | null
          route?: string
          session_id?: string | null
          source_label?: string
          source_system?: string
          stomach_fullness?: string | null
          substance_id?: string | null
          substance_name: string
          symptoms?: string
          tags?: string[]
          timezone?: string
          tolerance_context?: string
          unit?: string
          updated_at?: string
          user_id?: string
          volume_ml?: number | null
        }
        Update: {
          alcohol_abv_percent?: number | null
          alcohol_beverage_name?: string
          alcohol_beverage_type?: string
          alcohol_consumed_volume_ml?: number | null
          alcohol_container_volume_ml?: number | null
          alcohol_ethanol_grams?: number | null
          alcohol_pure_ethanol_ml?: number | null
          amount?: string
          archived?: boolean
          at?: string
          change_reason?: string | null
          context?: string
          created_at?: string
          demo?: boolean
          effective_dose?: Json | null
          effects?: string
          estimated_dose_sd?: number | null
          external_source_id?: string | null
          formulation?: string
          formulation_id?: string | null
          hidden_in_timeline?: boolean
          id?: string
          import_batch_id?: string | null
          information_origin?: string
          is_background_med?: boolean
          is_dose_estimate?: boolean
          is_unknown_dose?: boolean
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          meal_context?: NonNullable<Json>
          notes?: string
          product_snapshot?: Json | null
          route?: string
          session_id?: string | null
          source_label?: string
          source_system?: string
          stomach_fullness?: string | null
          substance_id?: string | null
          substance_name?: string
          symptoms?: string
          tags?: string[]
          timezone?: string
          tolerance_context?: string
          unit?: string
          updated_at?: string
          user_id?: string
          volume_ml?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "dose_entries_formulation_id_fkey"
            columns: ["formulation_id"]
            isOneToOne: false
            referencedRelation: "substance_formulations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dose_entries_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dose_entries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dose_entries_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      evidence_sources: {
        Row: {
          accessed_at: string | null
          authors: string
          conflict_of_interest: string
          created_at: string
          data_nature: string
          doi: string
          evidence_level: string
          formulation: string
          id: string
          import_batch_id: string | null
          journal: string
          legacy_id: string | null
          legacy_owner_id: string | null
          limitations: string
          notes: string
          organization: string
          pmid: string
          population: string
          route: string
          sample_size: string
          source_system: string
          status: string
          study_type: string
          substance_id: string | null
          title: string
          updated_at: string
          url: string
          user_id: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          accessed_at?: string | null
          authors?: string
          conflict_of_interest?: string
          created_at?: string
          data_nature?: string
          doi?: string
          evidence_level?: string
          formulation?: string
          id?: string
          import_batch_id?: string | null
          journal?: string
          legacy_id?: string | null
          legacy_owner_id?: string | null
          limitations?: string
          notes?: string
          organization?: string
          pmid?: string
          population?: string
          route?: string
          sample_size?: string
          source_system?: string
          status?: string
          study_type?: string
          substance_id?: string | null
          title?: string
          updated_at?: string
          url?: string
          user_id?: string
          year?: number | null
        }
        Update: {
          accessed_at?: string | null
          authors?: string
          conflict_of_interest?: string
          created_at?: string
          data_nature?: string
          doi?: string
          evidence_level?: string
          formulation?: string
          id?: string
          import_batch_id?: string | null
          journal?: string
          legacy_id?: string | null
          legacy_owner_id?: string | null
          limitations?: string
          notes?: string
          organization?: string
          pmid?: string
          population?: string
          route?: string
          sample_size?: string
          source_system?: string
          status?: string
          study_type?: string
          substance_id?: string | null
          title?: string
          updated_at?: string
          url?: string
          user_id?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "evidence_sources_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_sources_substance_fk"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      import_batches: {
        Row: {
          counts: NonNullable<Json>
          created_at: string
          file_names: string[]
          id: string
          owner_filter: string | null
          report: NonNullable<Json>
          source_system: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          counts?: NonNullable<Json>
          created_at?: string
          file_names?: string[]
          id?: string
          owner_filter?: string | null
          report?: NonNullable<Json>
          source_system: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          counts?: NonNullable<Json>
          created_at?: string
          file_names?: string[]
          id?: string
          owner_filter?: string | null
          report?: NonNullable<Json>
          source_system?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      interaction_assessments: {
        Row: {
          assessed_at: string
          created_at: string
          dose_entry_ids: string[]
          engine_version: string
          findings: NonNullable<Json>
          id: string
          import_batch_id: string | null
          legacy_id: string | null
          max_severity: string
          note: string
          reference_time: string | null
          snapshot: NonNullable<Json>
          source_system: string
          status: string
          substance_ids: string[]
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assessed_at?: string
          created_at?: string
          dose_entry_ids?: string[]
          engine_version?: string
          findings?: NonNullable<Json>
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          max_severity?: string
          note?: string
          reference_time?: string | null
          snapshot?: NonNullable<Json>
          source_system?: string
          status?: string
          substance_ids?: string[]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          assessed_at?: string
          created_at?: string
          dose_entry_ids?: string[]
          engine_version?: string
          findings?: NonNullable<Json>
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          max_severity?: string
          note?: string
          reference_time?: string | null
          snapshot?: NonNullable<Json>
          source_system?: string
          status?: string
          substance_ids?: string[]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "interaction_assessments_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      interaction_participants: {
        Row: {
          created_at: string
          id: string
          kind: string
          position: number
          rule_id: string
          substance_id: string | null
          updated_at: string
          user_id: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          position?: number
          rule_id: string
          substance_id?: string | null
          updated_at?: string
          user_id?: string
          value?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          position?: number
          rule_id?: string
          substance_id?: string | null
          updated_at?: string
          user_id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "interaction_participants_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "interaction_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interaction_participants_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      interaction_rules: {
        Row: {
          archived: boolean
          assessment_conduct: string
          canonical_key: string | null
          cardiovascular_effects: string
          caution: string
          change_reason: string | null
          clinical_relevance: string
          created_at: string
          domain: string
          dose_relation: string
          evidence: string
          evidence_quality: string
          evidence_summary: string
          id: string
          import_batch_id: string | null
          interaction_types: string[]
          legacy_id: string | null
          legacy_owner_id: string | null
          legacy_payload: Json | null
          legacy_updated_at: string | null
          limitations: string
          mechanism: string
          merged_into_id: string | null
          modifying_factors: string
          neurological_effects: string
          non_neutralization_note: string
          other_effects: string
          owner_substance_id: string | null
          possible_benefits: string
          possible_harms: string
          references: NonNullable<Json>
          respiratory_effects: string
          review_status: string
          reviewed_at: string | null
          route_formulation_relation: string
          severity: string
          source: string
          source_system: string
          time_relation: string
          title: string
          type: string
          updated_at: string
          user_id: string
          with_label: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          assessment_conduct?: string
          canonical_key?: string | null
          cardiovascular_effects?: string
          caution?: string
          change_reason?: string | null
          clinical_relevance?: string
          created_at?: string
          domain?: string
          dose_relation?: string
          evidence?: string
          evidence_quality?: string
          evidence_summary?: string
          id?: string
          import_batch_id?: string | null
          interaction_types?: string[]
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          limitations?: string
          mechanism?: string
          merged_into_id?: string | null
          modifying_factors?: string
          neurological_effects?: string
          non_neutralization_note?: string
          other_effects?: string
          owner_substance_id?: string | null
          possible_benefits?: string
          possible_harms?: string
          references?: NonNullable<Json>
          respiratory_effects?: string
          review_status?: string
          reviewed_at?: string | null
          route_formulation_relation?: string
          severity?: string
          source?: string
          source_system?: string
          time_relation?: string
          title?: string
          type?: string
          updated_at?: string
          user_id?: string
          with_label?: string
        }
        Update: {
          archived?: boolean
          assessment_conduct?: string
          canonical_key?: string | null
          cardiovascular_effects?: string
          caution?: string
          change_reason?: string | null
          clinical_relevance?: string
          created_at?: string
          domain?: string
          dose_relation?: string
          evidence?: string
          evidence_quality?: string
          evidence_summary?: string
          id?: string
          import_batch_id?: string | null
          interaction_types?: string[]
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          limitations?: string
          mechanism?: string
          merged_into_id?: string | null
          modifying_factors?: string
          neurological_effects?: string
          non_neutralization_note?: string
          other_effects?: string
          owner_substance_id?: string | null
          possible_benefits?: string
          possible_harms?: string
          references?: NonNullable<Json>
          respiratory_effects?: string
          review_status?: string
          reviewed_at?: string | null
          route_formulation_relation?: string
          severity?: string
          source?: string
          source_system?: string
          time_relation?: string
          title?: string
          type?: string
          updated_at?: string
          user_id?: string
          with_label?: string
        }
        Relationships: [
          {
            foreignKeyName: "interaction_rules_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interaction_rules_merged_into_id_fkey"
            columns: ["merged_into_id"]
            isOneToOne: false
            referencedRelation: "interaction_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interaction_rules_owner_substance_id_fkey"
            columns: ["owner_substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entries: {
        Row: {
          archived: boolean
          at: string
          body: string
          change_reason: string | null
          created_at: string
          data_nature: string
          external_source_id: string | null
          id: string
          import_batch_id: string | null
          is_favorite: boolean
          legacy_id: string | null
          legacy_owner_id: string | null
          legacy_payload: Json | null
          legacy_updated_at: string | null
          location: string
          ratings: NonNullable<Json>
          source_label: string
          source_system: string
          tags: string[]
          timed_notes: NonNullable<Json>
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          at?: string
          body?: string
          change_reason?: string | null
          created_at?: string
          data_nature?: string
          external_source_id?: string | null
          id?: string
          import_batch_id?: string | null
          is_favorite?: boolean
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          location?: string
          ratings?: NonNullable<Json>
          source_label?: string
          source_system?: string
          tags?: string[]
          timed_notes?: NonNullable<Json>
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          archived?: boolean
          at?: string
          body?: string
          change_reason?: string | null
          created_at?: string
          data_nature?: string
          external_source_id?: string | null
          id?: string
          import_batch_id?: string | null
          is_favorite?: boolean
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          location?: string
          ratings?: NonNullable<Json>
          source_label?: string
          source_system?: string
          tags?: string[]
          timed_notes?: NonNullable<Json>
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      library_interactions: {
        Row: {
          canonical_key: string
          created_at: string
          id: string
          participant_slugs: string[]
          payload: NonNullable<Json>
          severity: string
          title: string
          version: number
        }
        ComputedFields: never
        Insert: {
          canonical_key: string
          created_at?: string
          id?: string
          participant_slugs: string[]
          payload: NonNullable<Json>
          severity?: string
          title?: string
          version?: number
        }
        Update: {
          canonical_key?: string
          created_at?: string
          id?: string
          participant_slugs?: string[]
          payload?: NonNullable<Json>
          severity?: string
          title?: string
          version?: number
        }
        Relationships: []
      }
      library_reviews: {
        Row: {
          change_reason: string | null
          created_at: string
          id: string
          library_id: string
          library_version: number | null
          notes: string
          reviewed_at: string | null
          status: string
          substance_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          change_reason?: string | null
          created_at?: string
          id?: string
          library_id: string
          library_version?: number | null
          notes?: string
          reviewed_at?: string | null
          status?: string
          substance_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          change_reason?: string | null
          created_at?: string
          id?: string
          library_id?: string
          library_version?: number | null
          notes?: string
          reviewed_at?: string | null
          status?: string
          substance_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_reviews_library_id_fkey"
            columns: ["library_id"]
            isOneToOne: false
            referencedRelation: "library_substances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_reviews_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      library_substances: {
        Row: {
          brands: string[]
          categories: string[]
          completeness: string
          content_updated_at: string
          created_at: string
          drug_class: string
          generic: string
          id: string
          missing: string[]
          name: string
          payload: NonNullable<Json>
          slug: string
          sources: NonNullable<Json>
          summary: string
          synonyms: string[]
          version: number
        }
        ComputedFields: never
        Insert: {
          brands?: string[]
          categories?: string[]
          completeness?: string
          content_updated_at?: string
          created_at?: string
          drug_class?: string
          generic?: string
          id?: string
          missing?: string[]
          name: string
          payload: NonNullable<Json>
          slug: string
          sources?: NonNullable<Json>
          summary?: string
          synonyms?: string[]
          version?: number
        }
        Update: {
          brands?: string[]
          categories?: string[]
          completeness?: string
          content_updated_at?: string
          created_at?: string
          drug_class?: string
          generic?: string
          id?: string
          missing?: string[]
          name?: string
          payload?: NonNullable<Json>
          slug?: string
          sources?: NonNullable<Json>
          summary?: string
          synonyms?: string[]
          version?: number
        }
        Relationships: []
      }
      medication_inventory_lots: {
        Row: {
          created_at: string
          expiry_date: string | null
          id: string
          lot_code: string
          low_stock_threshold: number
          opening_quantity: number
          patient_medication_id: string
          storage_notes: string
          unit: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expiry_date?: string | null
          id?: string
          lot_code?: string
          low_stock_threshold?: number
          opening_quantity?: number
          patient_medication_id: string
          storage_notes?: string
          unit?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          expiry_date?: string | null
          id?: string
          lot_code?: string
          low_stock_threshold?: number
          opening_quantity?: number
          patient_medication_id?: string
          storage_notes?: string
          unit?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "medication_inventory_lots_patient_medication_id_fkey"
            columns: ["patient_medication_id"]
            isOneToOne: false
            referencedRelation: "patient_medications"
            referencedColumns: ["id"]
          },
        ]
      }
      medication_inventory_movements: {
        Row: {
          delta: number
          id: string
          lot_id: string
          notes: string
          reason: string
          recorded_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          delta: number
          id?: string
          lot_id: string
          notes?: string
          reason: string
          recorded_at?: string
          user_id?: string
        }
        Update: {
          delta?: number
          id?: string
          lot_id?: string
          notes?: string
          reason?: string
          recorded_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "medication_inventory_movements_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "medication_inventory_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      orthostatic_measurements: {
        Row: {
          created_at: string
          id: string
          notes: string
          protocol: string
          started_at: string
          symptoms: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string
          protocol?: string
          started_at?: string
          symptoms?: string[]
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string
          protocol?: string
          started_at?: string
          symptoms?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      patient_checkin_links: {
        Row: {
          checkin_id: string
          created_at: string
          id: string
          patient_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          checkin_id: string
          created_at?: string
          id?: string
          patient_id: string
          user_id?: string
        }
        Update: {
          checkin_id?: string
          created_at?: string
          id?: string
          patient_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_checkin_links_checkin_id_fkey"
            columns: ["checkin_id"]
            isOneToOne: true
            referencedRelation: "checkins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_checkin_links_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "clinical_patients"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_exposure_links: {
        Row: {
          created_at: string
          dose_entry_id: string
          id: string
          patient_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dose_entry_id: string
          id?: string
          patient_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          dose_entry_id?: string
          id?: string
          patient_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_exposure_links_dose_entry_id_fkey"
            columns: ["dose_entry_id"]
            isOneToOne: true
            referencedRelation: "dose_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_exposure_links_dose_entry_id_fkey"
            columns: ["dose_entry_id"]
            isOneToOne: true
            referencedRelation: "exposure_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_exposure_links_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "clinical_patients"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_medications: {
        Row: {
          created_at: string
          end_date: string | null
          formulation: string
          frequency: string
          id: string
          indication: string
          medication_name: string
          notes: string
          patient_id: string
          prescribed_dose: string
          prescriber: string
          regimen: NonNullable<Json>
          route: string
          start_date: string | null
          status: string
          substance_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date?: string | null
          formulation?: string
          frequency?: string
          id?: string
          indication?: string
          medication_name: string
          notes?: string
          patient_id: string
          prescribed_dose?: string
          prescriber?: string
          regimen?: NonNullable<Json>
          route?: string
          start_date?: string | null
          status?: string
          substance_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          end_date?: string | null
          formulation?: string
          frequency?: string
          id?: string
          indication?: string
          medication_name?: string
          notes?: string
          patient_id?: string
          prescribed_dose?: string
          prescriber?: string
          regimen?: NonNullable<Json>
          route?: string
          start_date?: string | null
          status?: string
          substance_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_medications_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "clinical_patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_medications_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      pd_effect_profiles: {
        Row: {
          category: string
          confidence: string
          created_at: string
          curve_profile_id: string | null
          effect_name: string
          evidence_source_id: string | null
          hysteresis_note: string
          id: string
          limitations: string
          offset_end_min: number | null
          onset_min: number | null
          peak_end_min: number | null
          peak_intensity: number | null
          peak_start_min: number | null
          residual_end_min: number | null
          source_text: string
          substance_id: string
          tolerance_note: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          confidence?: string
          created_at?: string
          curve_profile_id?: string | null
          effect_name: string
          evidence_source_id?: string | null
          hysteresis_note?: string
          id?: string
          limitations?: string
          offset_end_min?: number | null
          onset_min?: number | null
          peak_end_min?: number | null
          peak_intensity?: number | null
          peak_start_min?: number | null
          residual_end_min?: number | null
          source_text?: string
          substance_id: string
          tolerance_note?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          category?: string
          confidence?: string
          created_at?: string
          curve_profile_id?: string | null
          effect_name?: string
          evidence_source_id?: string | null
          hysteresis_note?: string
          id?: string
          limitations?: string
          offset_end_min?: number | null
          onset_min?: number | null
          peak_end_min?: number | null
          peak_intensity?: number | null
          peak_start_min?: number | null
          residual_end_min?: number | null
          source_text?: string
          substance_id?: string
          tolerance_note?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pd_effect_profiles_curve_profile_id_fkey"
            columns: ["curve_profile_id"]
            isOneToOne: false
            referencedRelation: "pk_curve_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pd_effect_profiles_evidence_source_id_fkey"
            columns: ["evidence_source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pd_effect_profiles_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      pharmacodynamic_targets: {
        Row: {
          action: string
          affinity_metric: string
          affinity_unit: string
          affinity_value: number | null
          confidence: string
          created_at: string
          efficacy_text: string
          evidence_source_id: string | null
          experimental_context: string
          functional_notes: string
          id: string
          import_batch_id: string | null
          legacy_id: string | null
          potency_text: string
          role: string
          selectivity: string
          source_system: string
          source_text: string
          species: string
          substance_id: string
          system: string
          target: string
          target_type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          affinity_metric?: string
          affinity_unit?: string
          affinity_value?: number | null
          confidence?: string
          created_at?: string
          efficacy_text?: string
          evidence_source_id?: string | null
          experimental_context?: string
          functional_notes?: string
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          potency_text?: string
          role?: string
          selectivity?: string
          source_system?: string
          source_text?: string
          species?: string
          substance_id: string
          system?: string
          target: string
          target_type?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          action?: string
          affinity_metric?: string
          affinity_unit?: string
          affinity_value?: number | null
          confidence?: string
          created_at?: string
          efficacy_text?: string
          evidence_source_id?: string | null
          experimental_context?: string
          functional_notes?: string
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          potency_text?: string
          role?: string
          selectivity?: string
          source_system?: string
          source_text?: string
          species?: string
          substance_id?: string
          system?: string
          target?: string
          target_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pharmacodynamic_targets_evidence_source_id_fkey"
            columns: ["evidence_source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pharmacodynamic_targets_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pharmacodynamic_targets_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      pharmacokinetic_parameters: {
        Row: {
          category: string
          confidence: string
          created_at: string
          data_nature: string
          evidence_source_id: string | null
          formulation_id: string | null
          formulation_label: string
          id: string
          import_batch_id: string | null
          legacy_id: string | null
          limitations: string
          notes: string
          parameter: string
          population: string
          range_max: number | null
          range_min: number | null
          route: string
          source_system: string
          source_text: string
          substance_id: string
          unit: string
          updated_at: string
          user_id: string
          value_numeric: number | null
          value_text: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          confidence?: string
          created_at?: string
          data_nature?: string
          evidence_source_id?: string | null
          formulation_id?: string | null
          formulation_label?: string
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          limitations?: string
          notes?: string
          parameter: string
          population?: string
          range_max?: number | null
          range_min?: number | null
          route?: string
          source_system?: string
          source_text?: string
          substance_id: string
          unit?: string
          updated_at?: string
          user_id?: string
          value_numeric?: number | null
          value_text?: string
        }
        Update: {
          category?: string
          confidence?: string
          created_at?: string
          data_nature?: string
          evidence_source_id?: string | null
          formulation_id?: string | null
          formulation_label?: string
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          limitations?: string
          notes?: string
          parameter?: string
          population?: string
          range_max?: number | null
          range_min?: number | null
          route?: string
          source_system?: string
          source_text?: string
          substance_id?: string
          unit?: string
          updated_at?: string
          user_id?: string
          value_numeric?: number | null
          value_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "pharmacokinetic_parameters_evidence_source_id_fkey"
            columns: ["evidence_source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pharmacokinetic_parameters_formulation_id_fkey"
            columns: ["formulation_id"]
            isOneToOne: false
            referencedRelation: "substance_formulations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pharmacokinetic_parameters_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pharmacokinetic_parameters_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      pk_curve_profiles: {
        Row: {
          absorption_lag_max: number | null
          absorption_lag_min: number | null
          after_effects_max: number | null
          after_effects_min: number | null
          come_up_max: number | null
          come_up_min: number | null
          confidence: string
          created_at: string
          dose_range_max: number | null
          dose_range_min: number | null
          dose_range_unit: string
          dose_scaling: string
          effect_duration_max: number | null
          effect_duration_min: number | null
          effect_onset_max: number | null
          effect_onset_min: number | null
          effect_timeline_confidence: string
          effect_timeline_limitations: string
          effect_timeline_source: string
          formulation: string
          formulation_id: string | null
          half_life_max: number | null
          half_life_min: number | null
          id: string
          import_batch_id: string | null
          ka_per_min: number | null
          label: string
          legacy_id: string | null
          limitations: string
          model: string
          model_source: string
          notes: string
          offset_duration_max: number | null
          offset_duration_min: number | null
          peak_duration_max: number | null
          peak_duration_min: number | null
          plateau_max: number | null
          plateau_min: number | null
          population: string
          reference_dose: number | null
          release: string
          route: string
          source: string
          source_system: string
          steady_state_max: number | null
          steady_state_min: number | null
          steady_state_source: string
          subjective_total_max: number | null
          subjective_total_min: number | null
          substance_id: string
          superposition_validated: boolean
          timeline_units: NonNullable<Json>
          tmax_max: number | null
          tmax_min: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          absorption_lag_max?: number | null
          absorption_lag_min?: number | null
          after_effects_max?: number | null
          after_effects_min?: number | null
          come_up_max?: number | null
          come_up_min?: number | null
          confidence?: string
          created_at?: string
          dose_range_max?: number | null
          dose_range_min?: number | null
          dose_range_unit?: string
          dose_scaling?: string
          effect_duration_max?: number | null
          effect_duration_min?: number | null
          effect_onset_max?: number | null
          effect_onset_min?: number | null
          effect_timeline_confidence?: string
          effect_timeline_limitations?: string
          effect_timeline_source?: string
          formulation?: string
          formulation_id?: string | null
          half_life_max?: number | null
          half_life_min?: number | null
          id?: string
          import_batch_id?: string | null
          ka_per_min?: number | null
          label?: string
          legacy_id?: string | null
          limitations?: string
          model?: string
          model_source?: string
          notes?: string
          offset_duration_max?: number | null
          offset_duration_min?: number | null
          peak_duration_max?: number | null
          peak_duration_min?: number | null
          plateau_max?: number | null
          plateau_min?: number | null
          population?: string
          reference_dose?: number | null
          release?: string
          route?: string
          source?: string
          source_system?: string
          steady_state_max?: number | null
          steady_state_min?: number | null
          steady_state_source?: string
          subjective_total_max?: number | null
          subjective_total_min?: number | null
          substance_id: string
          superposition_validated?: boolean
          timeline_units?: NonNullable<Json>
          tmax_max?: number | null
          tmax_min?: number | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          absorption_lag_max?: number | null
          absorption_lag_min?: number | null
          after_effects_max?: number | null
          after_effects_min?: number | null
          come_up_max?: number | null
          come_up_min?: number | null
          confidence?: string
          created_at?: string
          dose_range_max?: number | null
          dose_range_min?: number | null
          dose_range_unit?: string
          dose_scaling?: string
          effect_duration_max?: number | null
          effect_duration_min?: number | null
          effect_onset_max?: number | null
          effect_onset_min?: number | null
          effect_timeline_confidence?: string
          effect_timeline_limitations?: string
          effect_timeline_source?: string
          formulation?: string
          formulation_id?: string | null
          half_life_max?: number | null
          half_life_min?: number | null
          id?: string
          import_batch_id?: string | null
          ka_per_min?: number | null
          label?: string
          legacy_id?: string | null
          limitations?: string
          model?: string
          model_source?: string
          notes?: string
          offset_duration_max?: number | null
          offset_duration_min?: number | null
          peak_duration_max?: number | null
          peak_duration_min?: number | null
          plateau_max?: number | null
          plateau_min?: number | null
          population?: string
          reference_dose?: number | null
          release?: string
          route?: string
          source?: string
          source_system?: string
          steady_state_max?: number | null
          steady_state_min?: number | null
          steady_state_source?: string
          subjective_total_max?: number | null
          subjective_total_min?: number | null
          substance_id?: string
          superposition_validated?: boolean
          timeline_units?: NonNullable<Json>
          tmax_max?: number | null
          tmax_min?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pk_curve_profiles_formulation_id_fkey"
            columns: ["formulation_id"]
            isOneToOne: false
            referencedRelation: "substance_formulations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pk_curve_profiles_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pk_curve_profiles_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      substance_aliases: {
        Row: {
          alias: string
          created_at: string
          id: string
          kind: string
          normalized: string
          substance_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          created_at?: string
          id?: string
          kind?: string
          normalized: string
          substance_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          alias?: string
          created_at?: string
          id?: string
          kind?: string
          normalized?: string
          substance_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "substance_aliases_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      substance_effects: {
        Row: {
          category: string
          confidence: string
          context: string
          created_at: string
          direction: string
          dose_entry_id: string | null
          duration: string
          effect_name: string
          evidence_source_id: string | null
          id: string
          import_batch_id: string | null
          information_type: string
          intensity: number
          legacy_id: string | null
          notes: string
          onset: string
          panel: string
          source_system: string
          source_text: string
          substance_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          confidence?: string
          context?: string
          created_at?: string
          direction?: string
          dose_entry_id?: string | null
          duration?: string
          effect_name: string
          evidence_source_id?: string | null
          id?: string
          import_batch_id?: string | null
          information_type?: string
          intensity?: number
          legacy_id?: string | null
          notes?: string
          onset?: string
          panel?: string
          source_system?: string
          source_text?: string
          substance_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          category?: string
          confidence?: string
          context?: string
          created_at?: string
          direction?: string
          dose_entry_id?: string | null
          duration?: string
          effect_name?: string
          evidence_source_id?: string | null
          id?: string
          import_batch_id?: string | null
          information_type?: string
          intensity?: number
          legacy_id?: string | null
          notes?: string
          onset?: string
          panel?: string
          source_system?: string
          source_text?: string
          substance_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "substance_effects_dose_entry_id_fkey"
            columns: ["dose_entry_id"]
            isOneToOne: false
            referencedRelation: "dose_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "substance_effects_dose_entry_id_fkey"
            columns: ["dose_entry_id"]
            isOneToOne: false
            referencedRelation: "exposure_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "substance_effects_evidence_source_id_fkey"
            columns: ["evidence_source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "substance_effects_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "substance_effects_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      substance_formulations: {
        Row: {
          absorption_notes: string
          created_at: string
          evidence_source_id: string | null
          food_effect: string
          id: string
          import_batch_id: string | null
          label: string
          legacy_id: string | null
          manipulation_cautions: string
          notes: string
          presentation: string
          product_spec: NonNullable<Json>
          release_mechanism: string
          release_type: string
          route: string
          source_system: string
          source_text: string
          strength: string
          substance_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          absorption_notes?: string
          created_at?: string
          evidence_source_id?: string | null
          food_effect?: string
          id?: string
          import_batch_id?: string | null
          label?: string
          legacy_id?: string | null
          manipulation_cautions?: string
          notes?: string
          presentation?: string
          product_spec?: NonNullable<Json>
          release_mechanism?: string
          release_type?: string
          route?: string
          source_system?: string
          source_text?: string
          strength?: string
          substance_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          absorption_notes?: string
          created_at?: string
          evidence_source_id?: string | null
          food_effect?: string
          id?: string
          import_batch_id?: string | null
          label?: string
          legacy_id?: string | null
          manipulation_cautions?: string
          notes?: string
          presentation?: string
          product_spec?: NonNullable<Json>
          release_mechanism?: string
          release_type?: string
          route?: string
          source_system?: string
          source_text?: string
          strength?: string
          substance_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "substance_formulations_evidence_source_id_fkey"
            columns: ["evidence_source_id"]
            isOneToOne: false
            referencedRelation: "evidence_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "substance_formulations_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "substance_formulations_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      substances: {
        Row: {
          advanced: NonNullable<Json>
          allergies: string
          archived: boolean
          brands: string[]
          categories: string[]
          change_reason: string | null
          contraindications: string
          created_at: string
          custom: NonNullable<Json>
          demo: boolean
          drug_class: string
          emergency_signs: string
          forms: string[]
          generic: string
          id: string
          import_batch_id: string | null
          indications: string
          legacy_id: string | null
          legacy_owner_id: string | null
          legacy_payload: Json | null
          legacy_updated_at: string | null
          library_slug: string | null
          mechanism: string
          name: string
          notes: string
          pd_profile: NonNullable<Json>
          pk_events: NonNullable<Json>
          pk_props: NonNullable<Json>
          presentation: string
          profile_notes: string
          quality_status: string
          release: string[]
          review_status: string
          routes: string[]
          safety: NonNullable<Json>
          safety_profile: NonNullable<Json>
          source_links: string[]
          source_status: string
          source_system: string
          subclasses: string[]
          synonyms: string[]
          tags: string[]
          targets: string[]
          updated_at: string
          user_id: string
          warnings: string
        }
        ComputedFields: never
        Insert: {
          advanced?: NonNullable<Json>
          allergies?: string
          archived?: boolean
          brands?: string[]
          categories?: string[]
          change_reason?: string | null
          contraindications?: string
          created_at?: string
          custom?: NonNullable<Json>
          demo?: boolean
          drug_class?: string
          emergency_signs?: string
          forms?: string[]
          generic?: string
          id?: string
          import_batch_id?: string | null
          indications?: string
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          library_slug?: string | null
          mechanism?: string
          name: string
          notes?: string
          pd_profile?: NonNullable<Json>
          pk_events?: NonNullable<Json>
          pk_props?: NonNullable<Json>
          presentation?: string
          profile_notes?: string
          quality_status?: string
          release?: string[]
          review_status?: string
          routes?: string[]
          safety?: NonNullable<Json>
          safety_profile?: NonNullable<Json>
          source_links?: string[]
          source_status?: string
          source_system?: string
          subclasses?: string[]
          synonyms?: string[]
          tags?: string[]
          targets?: string[]
          updated_at?: string
          user_id?: string
          warnings?: string
        }
        Update: {
          advanced?: NonNullable<Json>
          allergies?: string
          archived?: boolean
          brands?: string[]
          categories?: string[]
          change_reason?: string | null
          contraindications?: string
          created_at?: string
          custom?: NonNullable<Json>
          demo?: boolean
          drug_class?: string
          emergency_signs?: string
          forms?: string[]
          generic?: string
          id?: string
          import_batch_id?: string | null
          indications?: string
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          library_slug?: string | null
          mechanism?: string
          name?: string
          notes?: string
          pd_profile?: NonNullable<Json>
          pk_events?: NonNullable<Json>
          pk_props?: NonNullable<Json>
          presentation?: string
          profile_notes?: string
          quality_status?: string
          release?: string[]
          review_status?: string
          routes?: string[]
          safety?: NonNullable<Json>
          safety_profile?: NonNullable<Json>
          source_links?: string[]
          source_status?: string
          source_system?: string
          subclasses?: string[]
          synonyms?: string[]
          tags?: string[]
          targets?: string[]
          updated_at?: string
          user_id?: string
          warnings?: string
        }
        Relationships: [
          {
            foreignKeyName: "substances_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      symptom_records: {
        Row: {
          at: string
          category: string
          certainty: string
          checkin_id: string | null
          created_at: string
          data_nature: string
          dose_entry_id: string | null
          id: string
          intensity: number | null
          journal_entry_id: string | null
          negated: boolean
          notes: string
          symptom: string
          updated_at: string
          user_id: string
          vital_sign_id: string | null
        }
        ComputedFields: never
        Insert: {
          at: string
          category?: string
          certainty?: string
          checkin_id?: string | null
          created_at?: string
          data_nature?: string
          dose_entry_id?: string | null
          id?: string
          intensity?: number | null
          journal_entry_id?: string | null
          negated?: boolean
          notes?: string
          symptom: string
          updated_at?: string
          user_id?: string
          vital_sign_id?: string | null
        }
        Update: {
          at?: string
          category?: string
          certainty?: string
          checkin_id?: string | null
          created_at?: string
          data_nature?: string
          dose_entry_id?: string | null
          id?: string
          intensity?: number | null
          journal_entry_id?: string | null
          negated?: boolean
          notes?: string
          symptom?: string
          updated_at?: string
          user_id?: string
          vital_sign_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "symptom_records_checkin_id_fkey"
            columns: ["checkin_id"]
            isOneToOne: false
            referencedRelation: "checkins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "symptom_records_dose_entry_id_fkey"
            columns: ["dose_entry_id"]
            isOneToOne: false
            referencedRelation: "dose_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "symptom_records_dose_entry_id_fkey"
            columns: ["dose_entry_id"]
            isOneToOne: false
            referencedRelation: "exposure_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "symptom_records_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "symptom_records_vital_sign_id_fkey"
            columns: ["vital_sign_id"]
            isOneToOne: false
            referencedRelation: "vital_signs"
            referencedColumns: ["id"]
          },
        ]
      }
      tolerance_records: {
        Row: {
          created_at: string
          effect: string
          exposure_duration: string
          id: string
          import_batch_id: string | null
          legacy_id: string | null
          legacy_owner_id: string | null
          legacy_payload: Json | null
          legacy_updated_at: string | null
          notes: string
          participant_kind: string
          participant_value: string
          recorded_at: string
          source_system: string
          status: string
          substance_id: string | null
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          effect?: string
          exposure_duration?: string
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          notes?: string
          participant_kind?: string
          participant_value?: string
          recorded_at?: string
          source_system?: string
          status?: string
          substance_id?: string | null
          type?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          effect?: string
          exposure_duration?: string
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          notes?: string
          participant_kind?: string
          participant_value?: string
          recorded_at?: string
          source_system?: string
          status?: string
          substance_id?: string | null
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tolerance_records_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tolerance_records_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
      vital_signs: {
        Row: {
          arm: string
          at: string
          change_reason: string | null
          created_at: string
          data_nature: string
          demo: boolean
          dia: number | null
          glucose: number | null
          hr: number | null
          id: string
          import_batch_id: string | null
          legacy_id: string | null
          legacy_owner_id: string | null
          legacy_payload: Json | null
          legacy_updated_at: string | null
          method: string
          minutes_after_change: number | null
          notes: string
          orthostatic_id: string | null
          orthostatic_step: number | null
          position: string
          rr: number | null
          source_system: string
          spo2: number | null
          symptoms: string[]
          sys: number | null
          temperature: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          arm?: string
          at: string
          change_reason?: string | null
          created_at?: string
          data_nature?: string
          demo?: boolean
          dia?: number | null
          glucose?: number | null
          hr?: number | null
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          method?: string
          minutes_after_change?: number | null
          notes?: string
          orthostatic_id?: string | null
          orthostatic_step?: number | null
          position?: string
          rr?: number | null
          source_system?: string
          spo2?: number | null
          symptoms?: string[]
          sys?: number | null
          temperature?: number | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          arm?: string
          at?: string
          change_reason?: string | null
          created_at?: string
          data_nature?: string
          demo?: boolean
          dia?: number | null
          glucose?: number | null
          hr?: number | null
          id?: string
          import_batch_id?: string | null
          legacy_id?: string | null
          legacy_owner_id?: string | null
          legacy_payload?: Json | null
          legacy_updated_at?: string | null
          method?: string
          minutes_after_change?: number | null
          notes?: string
          orthostatic_id?: string | null
          orthostatic_step?: number | null
          position?: string
          rr?: number | null
          source_system?: string
          spo2?: number | null
          symptoms?: string[]
          sys?: number | null
          temperature?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vital_signs_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vital_signs_orthostatic_id_fkey"
            columns: ["orthostatic_id"]
            isOneToOne: false
            referencedRelation: "orthostatic_measurements"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      clinical_timeline: {
        Row: {
          at: string | null
          detail: string | null
          id: string | null
          kind: string | null
          title: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      exposure_events: {
        Row: {
          amount: string | null
          at: string | null
          formulation: string | null
          id: string | null
          is_dose_estimate: boolean | null
          is_unknown_dose: boolean | null
          route: string | null
          session_id: string | null
          substance_id: string | null
          substance_name: string | null
          unit: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: string | null
          at?: string | null
          formulation?: string | null
          id?: string | null
          is_dose_estimate?: boolean | null
          is_unknown_dose?: boolean | null
          route?: string | null
          session_id?: string | null
          substance_id?: string | null
          substance_name?: string | null
          unit?: string | null
          user_id?: string | null
        }
        Update: {
          amount?: string | null
          at?: string | null
          formulation?: string | null
          id?: string | null
          is_dose_estimate?: boolean | null
          is_unknown_dose?: boolean | null
          route?: string | null
          session_id?: string | null
          substance_id?: string | null
          substance_name?: string | null
          unit?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dose_entries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dose_entries_substance_id_fkey"
            columns: ["substance_id"]
            isOneToOne: false
            referencedRelation: "substances"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      record_patient_dose: {
        Args: {
          p_dose: Json
          p_new_session?: string
          p_patient: string
          p_request: string
        }
        Returns: {
          alcohol_abv_percent: number | null
          alcohol_beverage_name: string
          alcohol_beverage_type: string
          alcohol_consumed_volume_ml: number | null
          alcohol_container_volume_ml: number | null
          alcohol_ethanol_grams: number | null
          alcohol_pure_ethanol_ml: number | null
          amount: string
          archived: boolean
          at: string
          change_reason: string | null
          context: string
          created_at: string
          demo: boolean
          effective_dose: Json | null
          effects: string
          estimated_dose_sd: number | null
          external_source_id: string | null
          formulation: string
          formulation_id: string | null
          hidden_in_timeline: boolean
          id: string
          import_batch_id: string | null
          information_origin: string
          is_background_med: boolean
          is_dose_estimate: boolean
          is_unknown_dose: boolean
          legacy_id: string | null
          legacy_owner_id: string | null
          legacy_payload: Json | null
          legacy_updated_at: string | null
          meal_context: NonNullable<Json>
          notes: string
          product_snapshot: Json | null
          route: string
          session_id: string | null
          source_label: string
          source_system: string
          stomach_fullness: string | null
          substance_id: string | null
          substance_name: string
          symptoms: string
          tags: string[]
          timezone: string
          tolerance_context: string
          unit: string
          updated_at: string
          user_id: string
          volume_ml: number | null
        }
        SetofOptions: {
          from: "*"
          to: "dose_entries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
