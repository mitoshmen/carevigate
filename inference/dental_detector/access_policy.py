"""Access scope is distinct from clinical/public medical approval."""
def research_preview_allowed(metadata):
    return metadata.get('clinical_validation') is False and metadata.get('public_deployment_approved') is False and (metadata.get('owner_research_preview_only') is True or (metadata.get('owner_research_preview_only') is False and metadata.get('deployment_mode')=='authenticated_experimental'))
